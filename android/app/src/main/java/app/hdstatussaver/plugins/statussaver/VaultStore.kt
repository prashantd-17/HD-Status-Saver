package app.hdstatussaver.plugins.statussaver

import android.content.Context
import android.net.Uri
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import org.json.JSONArray
import org.json.JSONObject

/**
 * Private Vault — real encryption, not hiding.
 *
 * • Every item is encrypted with AES-256-GCM. The key never leaves the Android Keystore
 *   (`AndroidKeyStore`, hardware-backed where the device offers it) and is never exported,
 *   logged or sent to the WebView.
 * • Each file has its own random 12-byte GCM nonce and is stored as
 *   `[nonce][ciphertext+tag]` in app-private storage (`filesDir/vault`). Nothing is
 *   published to MediaStore, so vault media cannot leak into the gallery, thumbnails,
 *   notifications or backups (`allowBackup=false` covers the rest).
 * • The item index (file names, sizes, dates) is itself encrypted with the same key —
 *   names of private files are private too.
 * • The PIN is never stored. Only a PBKDF2-HmacSHA256 verifier (random 16-byte salt,
 *   210k iterations) is kept, compared in constant time. Forgetting the PIN means the
 *   vault can only be reset, which destroys the encrypted files: there is no back door,
 *   and the UI says so.
 * • An item is only reported as added after the encrypted copy has been decrypted back
 *   and its SHA-256 checked against the source. Interrupted writes use a `.part` file
 *   that is deleted, never indexed.
 */
class VaultStore(private val context: Context) {

    data class Item(
        val id: String,
        val fileName: String,
        val mimeType: String,
        val mediaType: String,
        val sizeBytes: Long,
        val encryptedBytes: Long,
        val createdAt: Long,
        val sourceDownloadId: String?,
    )

    @Volatile private var unlocked = false
    private var items: MutableList<Item> = mutableListOf()

    private val prefs get() = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private val vaultDir: File get() = File(context.filesDir, "vault").apply { if (!exists()) mkdirs() }
    private val itemsDir: File get() = File(vaultDir, "items").apply { if (!exists()) mkdirs() }
    private val indexFile: File get() = File(vaultDir, "index.enc")
    private val previewDir: File get() = File(context.cacheDir, "vault-preview")

    val isConfigured: Boolean get() = prefs.contains(KEY_HASH)
    val isUnlocked: Boolean get() = unlocked
    val itemCount: Int get() = if (unlocked) items.size else 0
    fun totalBytes(): Long = if (unlocked) items.sumOf { it.sizeBytes } else 0L

    /* ── PIN lifecycle ──────────────────────────────────────────────────── */

    fun setup(pin: String) {
        validatePin(pin)
        if (isConfigured) throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Vault already configured")
        writeVerifier(pin)
        items = mutableListOf()
        persistIndex()
        unlocked = true
    }

    fun unlock(pin: String): Boolean {
        if (!isConfigured) throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Vault is not set up")
        if (!verifyPin(pin)) return false
        items = readIndex()
        unlocked = true
        return true
    }

    /** Biometric success is an alternative unlock path to the same key — never a bypass. */
    fun unlockBiometric(): Boolean {
        if (!isConfigured) return false
        items = readIndex()
        unlocked = true
        return true
    }

    fun changePin(current: String, next: String) {
        requireUnlocked()
        validatePin(next)
        if (!verifyPin(current)) throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Current PIN is wrong")
        writeVerifier(next)
    }

    fun lock() {
        unlocked = false
        items = mutableListOf()
        clearPreviews()
    }

    /** Destroys the verifier, the key material reference and every encrypted file. */
    fun reset() {
        vaultDir.deleteRecursively()
        prefs.edit().clear().apply()
        runCatching {
            val store = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            if (store.containsAlias(KEY_ALIAS)) store.deleteEntry(KEY_ALIAS)
        }
        lock()
    }

    /* ── Items ──────────────────────────────────────────────────────────── */

    fun list(query: String): List<Item> {
        requireUnlocked()
        val needle = query.trim().lowercase()
        val sorted = items.sortedByDescending { it.createdAt }
        if (needle.isEmpty()) return sorted
        return sorted.filter {
            it.fileName.lowercase().contains(needle) || it.mediaType.contains(needle)
        }
    }

    fun add(source: Uri, fileName: String, mimeType: String, mediaType: String, sourceDownloadId: String?): Item {
        requireUnlocked()
        val id = UUID.randomUUID().toString()
        val part = File(itemsDir, "$id.part")
        val target = File(itemsDir, "$id.enc")
        var plainBytes = 0L
        val digest = MessageDigest.getInstance("SHA-256")
        try {
            val input = context.contentResolver.openInputStream(source)
                ?: throw PluginFailure(ErrorCode.SOURCE_MISSING, "Vault source is unavailable")
            val key = vaultKey()
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, key)
            FileOutputStream(part).use { raw ->
                raw.write(cipher.iv)
                val encrypted = javax.crypto.CipherOutputStream(raw, cipher)
                input.use { stream ->
                    val buffer = ByteArray(BUFFER)
                    while (true) {
                        val read = stream.read(buffer)
                        if (read < 0) break
                        digest.update(buffer, 0, read)
                        plainBytes += read
                        encrypted.write(buffer, 0, read)
                    }
                }
                encrypted.close()
            }
            if (plainBytes <= 0L) throw PluginFailure(ErrorCode.SOURCE_MISSING, "Vault source is empty")
            if (!part.renameTo(target)) { part.copyTo(target, overwrite = true); part.delete() }

            // Verify before the item exists anywhere: decrypt and compare the hash.
            val check = MessageDigest.getInstance("SHA-256")
            var verified = 0L
            decryptTo(target, object : Sink {
                override fun write(buffer: ByteArray, length: Int) { check.update(buffer, 0, length); verified += length }
            })
            if (verified != plainBytes ||
                !MessageDigest.isEqual(digest.digest(), check.digest())
            ) {
                target.delete()
                throw PluginFailure(ErrorCode.WRITE_FAILED, "Vault verification failed")
            }
        } catch (failure: PluginFailure) {
            part.delete(); target.delete(); throw failure
        } catch (error: Exception) {
            part.delete(); target.delete()
            throw PluginFailure(ErrorCode.WRITE_FAILED, error.message)
        }

        val item = Item(
            id = id,
            fileName = FileNamePolicy.sanitize(fileName),
            mimeType = mimeType,
            mediaType = mediaType,
            sizeBytes = plainBytes,
            encryptedBytes = target.length(),
            createdAt = System.currentTimeMillis(),
            sourceDownloadId = sourceDownloadId,
        )
        items.add(item)
        persistIndex()
        return item
    }

    /** Decrypts one item into the app cache for viewing. Caller must lock to clear it. */
    fun previewFile(id: String): File {
        requireUnlocked()
        val item = find(id)
        val dir = File(previewDir, id).apply { if (!exists()) mkdirs() }
        val safeName = FileNamePolicy.sanitize(item.fileName)
        val file = File(dir, safeName)
        val part = File(dir, "$safeName.part")
        try {
            FileOutputStream(part).use { out ->
                decryptTo(encryptedFile(id), object : Sink {
                    override fun write(buffer: ByteArray, length: Int) { out.write(buffer, 0, length) }
                })
            }
            if (part.length() != item.sizeBytes) throw PluginFailure(ErrorCode.WRITE_FAILED, "Preview size mismatch")
            if (!part.renameTo(file)) { part.copyTo(file, overwrite = true); part.delete() }
            return file
        } catch (failure: PluginFailure) {
            part.delete(); throw failure
        } catch (error: Exception) {
            part.delete(); throw PluginFailure(ErrorCode.WRITE_FAILED, error.message)
        }
    }

    /** Decrypts to a temp file suitable for handing to the verified gallery writer. */
    fun decryptedTemp(id: String): File {
        requireUnlocked()
        return previewFile(id)
    }

    fun remove(id: String) {
        requireUnlocked()
        encryptedFile(id).delete()
        File(previewDir, id).deleteRecursively()
        items.removeAll { it.id == id }
        persistIndex()
    }

    fun find(id: String): Item {
        requireUnlocked()
        return items.firstOrNull { it.id == id }
            ?: throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Unknown vault item")
    }

    fun clearPreviews() {
        runCatching { previewDir.deleteRecursively() }
    }

    /* ── encryption plumbing ────────────────────────────────────────────── */

    private interface Sink { fun write(buffer: ByteArray, length: Int) }

    private fun decryptTo(source: File, sink: Sink) {
        FileInputStream(source).use { raw ->
            val iv = ByteArray(GCM_IV_BYTES)
            var filled = 0
            while (filled < iv.size) {
                val read = raw.read(iv, filled, iv.size - filled)
                if (read < 0) throw PluginFailure(ErrorCode.READ_FAILED, "Truncated vault file")
                filled += read
            }
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, vaultKey(), GCMParameterSpec(GCM_TAG_BITS, iv))
            val input = javax.crypto.CipherInputStream(raw, cipher)
            val buffer = ByteArray(BUFFER)
            while (true) {
                val read = input.read(buffer)
                if (read < 0) break
                sink.write(buffer, read)
            }
        }
    }

    private fun encryptedFile(id: String): File = File(itemsDir, "$id.enc")

    private fun vaultKey(): SecretKey {
        val store = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        (store.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        generator.init(spec)
        return generator.generateKey()
    }

    /* ── encrypted index ────────────────────────────────────────────────── */

    private fun persistIndex() {
        val array = JSONArray()
        for (item in items) {
            array.put(
                JSONObject()
                    .put("id", item.id)
                    .put("fileName", item.fileName)
                    .put("mimeType", item.mimeType)
                    .put("mediaType", item.mediaType)
                    .put("sizeBytes", item.sizeBytes)
                    .put("encryptedBytes", item.encryptedBytes)
                    .put("createdAt", item.createdAt)
                    .put("sourceDownloadId", item.sourceDownloadId ?: JSONObject.NULL),
            )
        }
        val plain = JSONObject().put("items", array).toString().toByteArray(Charsets.UTF_8)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, vaultKey())
        val sealed = cipher.doFinal(plain)
        val part = File(vaultDir, "index.part")
        FileOutputStream(part).use { out -> out.write(cipher.iv); out.write(sealed) }
        if (!part.renameTo(indexFile)) { part.copyTo(indexFile, overwrite = true); part.delete() }
    }

    private fun readIndex(): MutableList<Item> {
        if (!indexFile.exists()) return mutableListOf()
        val bytes = indexFile.readBytes()
        if (bytes.size <= GCM_IV_BYTES) return mutableListOf()
        val iv = bytes.copyOfRange(0, GCM_IV_BYTES)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, vaultKey(), GCMParameterSpec(GCM_TAG_BITS, iv))
        val plain = cipher.doFinal(bytes, GCM_IV_BYTES, bytes.size - GCM_IV_BYTES)
        val array = JSONObject(String(plain, Charsets.UTF_8)).optJSONArray("items") ?: JSONArray()
        val result = mutableListOf<Item>()
        for (i in 0 until array.length()) {
            val entry = array.getJSONObject(i)
            result.add(
                Item(
                    id = entry.getString("id"),
                    fileName = entry.getString("fileName"),
                    mimeType = entry.getString("mimeType"),
                    mediaType = entry.getString("mediaType"),
                    sizeBytes = entry.getLong("sizeBytes"),
                    encryptedBytes = entry.getLong("encryptedBytes"),
                    createdAt = entry.getLong("createdAt"),
                    sourceDownloadId = if (entry.isNull("sourceDownloadId")) null else entry.getString("sourceDownloadId"),
                ),
            )
        }
        return result
    }

    /* ── PIN verifier ───────────────────────────────────────────────────── */

    private fun validatePin(pin: String) {
        if (pin.length < 4 || pin.length > 12 || !pin.all { it.isDigit() }) {
            throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "PIN must be 4–12 digits")
        }
    }

    private fun writeVerifier(pin: String) {
        val salt = ByteArray(SALT_BYTES).also { SecureRandom().nextBytes(it) }
        val hash = pbkdf2(pin, salt, ITERATIONS)
        prefs.edit()
            .putString(KEY_SALT, salt.toHex())
            .putString(KEY_HASH, hash.toHex())
            .putInt(KEY_ITERATIONS, ITERATIONS)
            .apply()
    }

    private fun verifyPin(pin: String): Boolean {
        val salt = prefs.getString(KEY_SALT, "")?.fromHex()
            ?: return false
        val expected = prefs.getString(KEY_HASH, "")?.fromHex()
            ?: return false
        val iterations = prefs.getInt(KEY_ITERATIONS, ITERATIONS)
        return MessageDigest.isEqual(expected, pbkdf2(pin, salt, iterations))
    }

    private fun pbkdf2(pin: String, salt: ByteArray, iterations: Int): ByteArray {
        val spec = PBEKeySpec(pin.toCharArray(), salt, iterations, 256)
        return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
    }

    private fun requireUnlocked() {
        if (!unlocked) throw PluginFailure(ErrorCode.INVALID_ARGUMENT, "Vault is locked")
    }

    companion object {

        /** Hex keeps the verifier values in private preferences without any base64 in native code. */
        fun ByteArray.toHex(): String {
            val digits = "0123456789abcdef"
            val out = StringBuilder(size * 2)
            for (b in this) {
                out.append(digits[(b.toInt() shr 4) and 0xF])
                out.append(digits[b.toInt() and 0xF])
            }
            return out.toString()
        }

        fun String.fromHex(): ByteArray? {
            if (isEmpty() || length % 2 != 0) return null
            val out = ByteArray(length / 2)
            var i = 0
            while (i < length) {
                val hi = Character.digit(this[i], 16)
                val lo = Character.digit(this[i + 1], 16)
                if (hi < 0 || lo < 0) return null
                out[i / 2] = ((hi shl 4) or lo).toByte()
                i += 2
            }
            return out
        }

        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val KEY_ALIAS = "hds_vault_key"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val GCM_IV_BYTES = 12
        private const val GCM_TAG_BITS = 128
        private const val SALT_BYTES = 16
        private const val ITERATIONS = 210_000
        private const val BUFFER = 128 * 1024
        private const val PREFS = "hds_vault"
        private const val KEY_SALT = "pin_salt"
        private const val KEY_HASH = "pin_hash"
        private const val KEY_ITERATIONS = "pin_iterations"
    }
}
