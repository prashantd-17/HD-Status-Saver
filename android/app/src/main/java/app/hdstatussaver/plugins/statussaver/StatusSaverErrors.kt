package app.hdstatussaver.plugins.statussaver

import com.getcapacitor.PluginCall

/**
 * Structured error codes.
 *
 * Every failure the Angular layer can act on has a stable code here. The native layer
 * never sends user-facing copy: it sends a code (plus an English developer `detail` that
 * is only logged), and the web layer maps the code to a localised message. That keeps
 * native and Angular messages consistent across all eleven languages.
 */
enum class ErrorCode(val code: String) {
    NO_FOLDER_SELECTED("NO_FOLDER_SELECTED"),
    FOLDER_PERMISSION_LOST("FOLDER_PERMISSION_LOST"),
    FOLDER_UNREADABLE("FOLDER_UNREADABLE"),
    FOLDER_EMPTY("FOLDER_EMPTY"),
    PICKER_CANCELLED("PICKER_CANCELLED"),
    PICKER_UNAVAILABLE("PICKER_UNAVAILABLE"),
    SCAN_FAILED("SCAN_FAILED"),
    SOURCE_MISSING("SOURCE_MISSING"),
    UNSUPPORTED_FORMAT("UNSUPPORTED_FORMAT"),
    READ_FAILED("READ_FAILED"),
    WRITE_FAILED("WRITE_FAILED"),
    INSUFFICIENT_STORAGE("INSUFFICIENT_STORAGE"),
    NO_SHARE_TARGET("NO_SHARE_TARGET"),
    PLAYER_UNAVAILABLE("PLAYER_UNAVAILABLE"),
    WHATSAPP_NOT_INSTALLED("WHATSAPP_NOT_INSTALLED"),
    STORAGE_UNAVAILABLE("STORAGE_UNAVAILABLE"),
    DATABASE_FAILED("DATABASE_FAILED"),
    INVALID_ARGUMENT("INVALID_ARGUMENT"),
    CANCELLED("CANCELLED"),
}

/** Exception carrying a code the web layer understands. */
class PluginFailure(val errorCode: ErrorCode, val detail: String? = null) : Exception(detail ?: errorCode.code)

/**
 * Rejects a call with a structured code. Capacitor surfaces this to JavaScript as
 * `error.code`, so `PluginListenerHandle`/`try … catch` code on the web can branch on it.
 */
fun PluginCall.rejectWith(failure: PluginFailure) {
    reject(failure.message ?: failure.errorCode.code, failure.errorCode.code)
}

/** Runs [work], translating any exception into a structured rejection. */
inline fun PluginCall.guard(work: () -> Unit) {
    try {
        work()
    } catch (failure: PluginFailure) {
        rejectWith(failure)
    } catch (error: SecurityException) {
        rejectWith(PluginFailure(ErrorCode.FOLDER_PERMISSION_LOST, error.message))
    } catch (error: Exception) {
        rejectWith(PluginFailure(ErrorCode.SCAN_FAILED, error.message))
    }
}
