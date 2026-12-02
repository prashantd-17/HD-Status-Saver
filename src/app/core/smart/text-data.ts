import type { CaptionCategory, CaptionTone, TextLanguage } from './smart-types';

/**
 * The line banks behind the caption and description generators.
 *
 * This is a **local template engine**, not a language model: category lines, tone phrases and
 * topic connectors are stored per language and combined deterministically. That keeps it
 * offline, instant, free and predictable — and it is why the UI calls it "local templates"
 * rather than AI.
 *
 * English, Hindi and Marathi ship their own banks. Other locales use the English bank and the
 * UI shows a notice instead of pretending the output is in that language.
 */

export interface TextBank {
  readonly lines: Record<CaptionCategory, readonly string[]>;
  readonly tones: Record<CaptionTone, readonly string[]>;
  /** Connectors may contain `{topic}`. */
  readonly connectors: readonly string[];
}

const EN: TextBank = {
  lines: {
    motivation: ['Start where you are. Use what you have.', 'Small steps still move the mountain.'],
    love: ['You are my favourite notification.', 'Some people simply feel like home.'],
    friendship: ['Same chaos, different day.', 'Friends make ordinary days worth posting.'],
    attitude: ['Not available for nonsense.', 'I set the tone, not the trend.'],
    travel: ['Collecting places, not things.', 'New city, same curiosity.'],
    birthday: ['Another year, better stories.', 'Cake first, plans later.'],
    celebration: ['Good news looks good on us.', 'Worth celebrating, worth remembering.'],
    festival: ['Lights, sweets and good company.', 'Festival mood: on.'],
    sad: ['Some days are quiet. That is allowed.', 'Healing is not a straight line.'],
    success: ['Worked for it. Still working for it.', 'Progress, quietly.'],
    life: ['Ordinary days, carefully kept.', 'Life lives in the small stuff.'],
    funny: ['I am not lazy, I am on energy saving mode.', 'My plans cancelled themselves.'],
  },
  tones: {
    simple: ['Keeping it simple.', 'That is all.'],
    emotional: ['This one stays with me.', 'Some feelings do not need words.'],
    professional: ['Sharing a small update.', 'Here is what I have been working on.'],
    funny: ['No filter, just vibes.', 'Do not ask, I do not know either.'],
    inspirational: ['Keep going — you are closer than yesterday.', 'Start small, stay consistent.'],
    stylish: ['Details matter.', 'Mood: minimal.'],
  },
  connectors: ['{topic} — one frame at a time.', 'About {topic}: keeping it real.'],
};

const HI: TextBank = {
  lines: {
    motivation: ['जहाँ हैं वहीं से शुरू करें, जो है उसी से।', 'छोटे कदम भी पहाड़ हिला देते हैं।'],
    love: ['तुम मेरी पसंदीदा खबर हो।', 'कुछ लोग घर जैसा महसूस कराते हैं।'],
    friendship: ['वही शरारतें, नया दिन।', 'दोस्तों से आम दिन भी खास हो जाता है।'],
    attitude: ['बकवास के लिए समय नहीं है।', 'मैं अपना रास्ता चुनता हूँ, भीड़ का नहीं।'],
    travel: ['चीज़ें नहीं, जगहें जमा कर रहा हूँ।', 'नया शहर, वही जिज्ञासा।'],
    birthday: ['एक और साल, और बेहतर कहानियाँ।', 'पहले केक, बाद में योजनाएँ।'],
    celebration: ['अच्छी खबर हम पर अच्छी लगती है।', 'जश्न मनाने लायक, याद रखने लायक।'],
    festival: ['रोशनी, मिठाई और अपने लोग।', 'त्योहार का मूड चालू है।'],
    sad: ['कुछ दिन शांत होते हैं, यह ठीक है।', 'भरना सीधी रेखा नहीं होती।'],
    success: ['मेहनत की, अब भी कर रहा हूँ।', 'तरक्की, चुपचाप।'],
    life: ['आम दिन, सँभाल कर रखे हुए।', 'जीवन छोटी-छोटी चीज़ों में है।'],
    funny: ['मैं आलसी नहीं, ऊर्जा बचा रहा हूँ।', 'मेरी योजनाएँ खुद ही रद्द हो गईं।'],
  },
  tones: {
    simple: ['सीधी बात।', 'बस इतना ही।'],
    emotional: ['यह पल मेरे साथ रहेगा।', 'कुछ एहसास शब्दों के बिना भी समझ आते हैं।'],
    professional: ['एक छोटी सी खबर साझा कर रहा हूँ।', 'यह रहा जिस पर मैं काम कर रहा था।'],
    funny: ['कोई फ़िल्टर नहीं, बस मूड।', 'मत पूछो, मुझे भी नहीं पता।'],
    inspirational: ['चलते रहो, कल से आगे हो।', 'छोटा शुरू करो, लगातार रहो।'],
    stylish: ['बारीकियाँ मायने रखती हैं।', 'मूड: सादा और साफ़।'],
  },
  connectors: ['{topic} — एक-एक पल।', '{topic} पर: सच्चाई के साथ।'],
};

const MR: TextBank = {
  lines: {
    motivation: ['जिथे आहात तिथूनच सुरुवात करा.', 'छोटी पावलेही डोंगर हलवतात.'],
    love: ['तू माझी आवडती बातमी आहेस.', 'काही माणसं घरासारखी वाटतात.'],
    friendship: ['तीच गमती, नवा दिवस.', 'मित्रांमुळे साधे दिवसही खास होतात.'],
    attitude: ['फालतू गोष्टींसाठी वेळ नाही.', 'मी माझा मार्ग निवडतो, गर्दीचा नाही.'],
    travel: ['वस्तू नाही, ठिकाणं साठवतोय.', 'नवं शहर, तीच उत्सुकता.'],
    birthday: ['अजून एक वर्ष, अधिक चांगल्या गोष्टी.', 'आधी केक, नंतर योजना.'],
    celebration: ['चांगली बातमी आपल्याला शोभते.', 'साजरा करण्यासारखं, लक्षात ठेवण्यासारखं.'],
    festival: ['दिवे, मिठाई आणि आपली माणसं.', 'सणाचा मूड सुरू आहे.'],
    sad: ['काही दिवस शांत असतात, ते ठीक आहे.', 'भरून येणं सरळ रेषेत नसतं.'],
    success: ['कष्ट केले, अजूनही करतोय.', 'प्रगती, शांतपणे.'],
    life: ['साधे दिवस, जपून ठेवलेले.', 'आयुष्य छोट्या गोष्टींत आहे.'],
    funny: ['मी आळशी नाही, एनर्जी वाचवतोय.', 'माझ्या योजना स्वतःच रद्द झाल्या.'],
  },
  tones: {
    simple: ['सरळ गोष्ट.', 'एवढंच.'],
    emotional: ['हा क्षण माझ्यासोबत राहील.', 'काही भावना शब्दांशिवाय कळतात.'],
    professional: ['एक छोटी अपडेट देतोय.', 'हे आहे ज्यावर मी काम करत होतो.'],
    funny: ['फिल्टर नाही, फक्त मूड.', 'विचारू नका, मलाही माहीत नाही.'],
    inspirational: ['चालत राहा, उद्यापेक्षा पुढे आहात.', 'लहान सुरुवात, सातत्य टिकवा.'],
    stylish: ['तपशील महत्त्वाचे असतात.', 'मूड: साधा आणि सुटसुटीत.'],
  },
  connectors: ['{topic} — एका पावलाने.', '{topic} बद्दल: प्रामाणिकपणे.'],
};

export const TEXT_BANKS: Partial<Record<TextLanguage, TextBank>> = { en: EN, hi: HI, mr: MR };

/** Locale code → bank language. Only these three ship content today. */
export function bankLanguageFor(locale: string): { language: TextLanguage; fellBack: boolean } {
  const base = locale.split('-')[0];
  if (base === 'hi') return { language: 'hi', fellBack: false };
  if (base === 'mr') return { language: 'mr', fellBack: false };
  if (base === 'en') return { language: 'en', fellBack: false };
  return { language: 'en', fellBack: true };
}

export function bankFor(language: TextLanguage): TextBank {
  return TEXT_BANKS[language] ?? EN;
}
