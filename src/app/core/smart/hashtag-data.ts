import type { CaptionCategory, TextLanguage } from './smart-types';

/**
 * Bundled hashtag sets.
 *
 * These are hand-written, category-based suggestion sets — **not** trending data. Nothing
 * here talks to a social network, and the UI never claims a tag is popular or trending.
 * Native-script tags are included for Hindi and Marathi because those scripts are searchable
 * on the major platforms.
 */
export interface HashtagBank {
  readonly category: Record<CaptionCategory, readonly string[]>;
  readonly generic: readonly string[];
  readonly languageTags: readonly string[];
}

const EN: HashtagBank = {
  category: {
    motivation: ['#motivation', '#dailygrind', '#keepgoing', '#selfgrowth', '#mindset'],
    love: ['#love', '#couplegoals', '#together', '#heartfelt', '#romance'],
    friendship: ['#friendship', '#squad', '#goodtimes', '#memories', '#together'],
    attitude: ['#attitude', '#confidence', '#ownstyle', '#bold', '#nofilter'],
    travel: ['#travel', '#wanderlust', '#explore', '#roadtrip', '#newcity'],
    birthday: ['#birthday', '#happybirthday', '#celebration', '#cake', '#newyear'],
    celebration: ['#celebration', '#goodnews', '#milestone', '#gratitude', '#party'],
    festival: ['#festival', '#festiveseason', '#lights', '#tradition', '#family'],
    sad: ['#quietdays', '#healing', '#reflection', '#feelings', '#slowmornings'],
    success: ['#success', '#hardwork', '#progress', '#goals', '#achievement'],
    life: ['#life', '#everyday', '#moments', '#simplepleasures', '#diary'],
    funny: ['#funny', '#relatable', '#lol', '#mood', '#energysaving'],
  },
  generic: ['#hdstatussaver', '#status', '#whatsappstatus', '#reels', '#instadaily'],
  languageTags: ['#english'],
};

const HI: HashtagBank = {
  category: {
    motivation: ['#प्रेरणा', '#मेहनत', '#लक्ष्य', '#आत्मविश्वास', '#सफर'],
    love: ['#प्यार', '#रिश्ता', '#दिल', '#साथ', '#मोहब्बत'],
    friendship: ['#दोस्ती', '#यारी', '#यादें', '#साथ', '#दोस्त'],
    attitude: ['#अंदाज', '#आत्मविश्वास', '#अपनास्टाइल', '#बेबाक', '#स्वैग'],
    travel: ['#सफर', '#यात्रा', '#घूमना', '#नईजगह', '#पहाड़'],
    birthday: ['#जन्मदिन', '#जन्मदिनमुबारक', '#केक', '#खुशियां', '#सेलिब्रेशन'],
    celebration: ['#जश्न', '#खुशखबरी', '#सफलता', '#आभार', '#मौका'],
    festival: ['#त्योहार', '#रोशनी', '#मिठाई', '#परंपरा', '#परिवार'],
    sad: ['#शांतिदिन', '#एहसास', '#सुकून', '#विचार', '#धीरेचलो'],
    success: ['#सफलता', '#मेहनत', '#तरक्की', '#लक्ष्य', '#उपलब्धि'],
    life: ['#जिंदगी', '#ज़िंदगी', '#पल', '#आमदिन', '#यादें'],
    funny: ['#मजेदार', '#हंसी', '#मूड', '#मज़ाक', '#आलस'],
  },
  generic: ['#hdstatussaver', '#स्टेटस', '#व्हाट्सएपस्टेटस', '#रोज', '#भारत'],
  languageTags: ['#हिंदी', '#hindi'],
};

const MR: HashtagBank = {
  category: {
    motivation: ['#प्रेरणा', '#कष्ट', '#ध्येय', '#आत्मविश्वास', '#प्रवास'],
    love: ['#प्रेम', '#नातं', '#मन', '#सोबत', '#माया'],
    friendship: ['#मैत्री', '#मित्र', '#आठवणी', '#एकत्र', '#दोस्ती'],
    attitude: ['#स्टाइल', '#आत्मविश्वास', '#स्वतःचा', '#बेधडक', '#स्वॅग'],
    travel: ['#प्रवास', '#सहल', '#फिरणं', '#नवीनठिकाण', '#डोंगर'],
    birthday: ['#वाढदिवस', '#वाढदिवसाच्याशुभेच्छा', '#केक', '#आनंद', '#सेलिब्रेशन'],
    celebration: ['#जल्लोष', '#चांगलीबातमी', '#यश', '#कृतज्ञता', '#सण'],
    festival: ['#सण', '#दिवाळी', '#रोषणाई', '#परंपरा', '#कुटुंब'],
    sad: ['#शांतता', '#भावना', '#सुकून', '#विचार', '#हळूच'],
    success: ['#यश', '#कष्ट', '#प्रगती', '#ध्येय', '#यशस्वी'],
    life: ['#आयुष्य', '#जगणं', '#क्षण', '#साधेपण', '#आठवणी'],
    funny: ['#मजेदार', '#हसू', '#मूड', '#विनोद', '#आळशी'],
  },
  generic: ['#hdstatussaver', '#स्टेटस', '#व्हॉट्सअ‍ॅपस्टेटस', '#रोज', '#महाराष्ट्र'],
  languageTags: ['#मराठी', '#marathi'],
};

export const HASHTAG_BANKS: Partial<Record<TextLanguage, HashtagBank>> = { en: EN, hi: HI, mr: MR };
