/* Santa's lines and scripted replies (ported from the teammate's demo). Scripted replies are used when the AI is not configured or does not answer in time. */
export type Lang = 'en' | 'bn'
export const TEXT: Record<Lang, { greet: (n: string) => string; bye: (n: string) => string; states: Record<string, string>; tap: string; stop: string; noVoiceIn: string; micBlocked: string; noVoiceOut: string }> = {
  en: {
    greet: (n: string) => `Ho ho ho! Hello, ${n}! It's Santa, calling all the way from the North Pole. What would you like to talk about?`,
    bye: (n: string) => `Oh my, the reindeer are stamping their hooves, ${n}! I have to fly. But my wise old friends at Epic Luminaries would love to talk with you. Merry Christmas!`,
    states: { idle: "On the line", listening: "Listening", thinking: "Thinking", speaking: "Speaking", connecting: "Connecting" },
    tap: "Tap to talk", stop: "Listening… tap to send",
    noVoiceIn: "Voice input isn't available in this browser, so type to Santa below. Chrome or Edge lets you talk out loud.",
    micBlocked: "Your microphone is blocked. Allow it in the address bar, or type to Santa below.",
    noVoiceOut: "",
  },
  bn: {
    greet: (n: string) => `হো হো হো! হ্যালো, ${n}! আমি সান্তা, উত্তর মেরু থেকে ফোন করছি। বলো তো, কী নিয়ে গল্প করবে?`,
    bye: (n: string) => `ওহ, আমার হরিণেরা তাড়া দিচ্ছে, ${n}! এখন উড়ে যেতে হবে। কিন্তু Epic Luminaries-এ আমার জ্ঞানী বন্ধুরা তোমার সাথে কথা বলতে চায়। মেরি ক্রিসমাস!`,
    states: { idle: "লাইনে আছেন", listening: "শুনছেন", thinking: "ভাবছেন", speaking: "বলছেন", connecting: "সংযোগ হচ্ছে" },
    tap: "কথা বলতে চাপুন", stop: "শুনছি… পাঠাতে চাপুন",
    noVoiceIn: "এই ব্রাউজারে ভয়েস ইনপুট নেই, তাই নিচে টাইপ করুন। Chrome বা Edge-এ মুখে বলা যায়।",
    micBlocked: "মাইক্রোফোন বন্ধ আছে। অ্যাড্রেস বারে অনুমতি দিন, অথবা টাইপ করুন।",
    noVoiceOut: "এই ডিভাইসে বাংলা ভয়েস নেই, তাই সান্তার কথা লেখায় দেখানো হচ্ছে।",
  },
};

export const SCRIPT: Record<string, any> = {
  en: [
    [/real|robot|\bai\b|fake|computer/i, "Ho ho ho! I'm Santa as Epic Luminaries imagines him, an AI character. But the kindness you share at Christmas is very real. What kind thing will you do this week?"],
    [/gift|present|want|wish|toy|bring|get me/i, "Ho ho ho, what a lovely wish! I've asked the elves to write it down in the big book. What else makes you happy at Christmas?"],
    [/reindeer|rudolph|sleigh|fly/i, "The reindeer are wonderful! Rudolph's nose is extra bright this year, and Dasher keeps showing off. Which reindeer is your favourite?"],
    [/elf|elves|workshop|make/i, "The elves are busy painting toy trains and wrapping a mountain of presents. They sing while they work! What would you make if you were an elf?"],
    [/mrs|wife/i, "Mrs. Claus says hello! She's baking her famous gingerbread right now, and the whole workshop smells sweet. Do you like gingerbread?"],
    [/cookie|milk|eat|food|hungry|cake/i, "Cookies and milk are my favourite fuel for the long ride! Chocolate chip is hard to beat. What treat would you leave out for me?"],
    [/nice|naughty|good|list|behave/i, "I've checked my list, and I can see you're trying your best. Being kind to others is the best thing of all. Who have you helped lately?"],
    [/snow|cold|north pole|weather/i, "It's snowing softly here at the North Pole, and the stars are bright. Is it cold where you are tonight?"],
    [/sad|scared|hurt|afraid|lonely/i, "I'm sorry you feel that way. Please talk to a parent, teacher or another grown-up you trust right away. They care about you, and so do I."],
    [/hello|hi\b|hey|how are you/i, "Ho ho ho, I'm jolly as ever, thank you for asking! Getting ready for the big night. How are you feeling about Christmas?"],
  ],
  enDefault: [
    "Ho ho ho! That's wonderful to hear. Tell me, what's your favourite thing about Christmas?",
    "My, my, you have a lot to say, and I love it! What song makes you feel the most Christmassy?",
    "That made me chuckle into my beard! What would you like to ask the elves?",
    "Ho ho ho! Christmas is all about sharing joy. Who would you like to surprise this year?",
  ],
  bn: [
    [/সত্যি|রোবট|এআই|ai/i, "হো হো হো! আমি Epic Luminaries-এর কল্পনার সান্তা, একটা এআই চরিত্র। কিন্তু ক্রিসমাসের ভালোবাসা একদম সত্যি! এই সপ্তাহে তুমি কার জন্য ভালো কিছু করবে?"],
    [/উপহার|গিফট|চাই|খেলনা|ইচ্ছা/i, "হো হো হো, কী সুন্দর ইচ্ছা! এলফদের বলেছি বড় খাতায় লিখে রাখতে। ক্রিসমাসে আর কী তোমাকে খুশি করে?"],
    [/হরিণ|রুডলফ|স্লেজ/i, "আমার হরিণেরা দারুণ! এবার রুডলফের নাক আরও উজ্জ্বল। তোমার প্রিয় কোনটা?"],
    [/মন খারাপ|ভয়|কষ্ট|একা/i, "শুনে খারাপ লাগছে। এখনই বাবা-মা, শিক্ষক বা বিশ্বাসী কোনো বড়দের সাথে কথা বলো। তারা তোমাকে ভালোবাসে, আমিও।"],
    [/হ্যালো|হাই|কেমন/i, "হো হো হো, আমি খুব ভালো আছি! বড় রাতের প্রস্তুতি চলছে। তুমি কেমন আছো?"],
  ],
  bnDefault: [
    "হো হো হো! শুনে খুব ভালো লাগলো। বলো তো, ক্রিসমাসের কোন জিনিসটা তোমার সবচেয়ে প্রিয়?",
    "বাহ, দারুণ বলেছো! এলফদের কিছু জিজ্ঞেস করতে চাও?",
    "হো হো হো! ক্রিসমাস মানে আনন্দ ভাগ করে নেওয়া। এবার কাকে চমকে দিতে চাও?",
  ],
};

let defaultTurn = 0
export function scriptedReply(text: string, lang: Lang): string {
  for (const [re, line] of SCRIPT[lang] as [RegExp, string][]) if (re.test(text)) return line
  const pool = SCRIPT[lang + 'Default'] as string[]
  return pool[defaultTurn++ % pool.length]
}
