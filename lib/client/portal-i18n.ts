export type PortalLocale = "en" | "hi" | "hinglish";

export const PORTAL_LOCALE_LABELS: Record<PortalLocale, string> = {
  en: "English",
  hi: "हिन्दी",
  hinglish: "Hinglish",
};

export const PORTAL_LOCALE_STORAGE_KEY = "legacyvault.portal.locale";

export interface PortalMessages {
  languageLabel: string;
  hello: (name: string) => string;
  grantLabel: Record<"DIRECT_SHARE" | "DMS_RELEASE" | "EMERGENCY_ACCESS", string>;
  readOnlyUntil: (dateTime: string) => string;
  verifyTitle: string;
  verifyBody: (sentTo: string, expiresAt: string) => string;
  verifyCodeLabel: string;
  verifySubmit: string;
  verifyResend: string;
  verifyHint: string;
  refusedTitle: string;
  refusedFallback: string;
  refusedHint: string;
  whyTitle: string;
  whyBody: (ownerName: string) => string;
  authorizedBy: string;
  authorizedValue: (ownerName: string) => string;
  releasedLabel: string;
  accessUntilLabel: string;
  whyFooter: (ownerName: string, verified: boolean) => string;
  documentsTitle: string;
  openBtn: string;
  decryptBtn: string;
  videosTitle: string;
  videoFallbackSubtitle: string;
  playBtn: string;
  assetsTitle: string;
  assetsNote: string;
  planSectionsTitle: string;
  planAvailable: string;
  planIncomplete: string;
  readBtn: string;
  signOutBtn: string;
  signedOutMessage: string;
}

export const PORTAL_TRANSLATIONS: Record<PortalLocale, PortalMessages> = {
  en: {
    languageLabel: "Language",
    hello: (name) => `Hello ${name},`,
    grantLabel: {
      DIRECT_SHARE: "shared these with you directly",
      DMS_RELEASE: "arranged for these to reach you",
      EMERGENCY_ACCESS: "granted you emergency access to these",
    },
    readOnlyUntil: (dt) => `Read-only access, open until ${dt}.`,
    verifyTitle: "Confirm it is you",
    verifyBody: (sentTo, exp) =>
      `This link was shared under an emergency release. Before anything opens, enter the 6-digit code we just sent to ${sentTo}. It expires at ${exp}.`,
    verifyCodeLabel: "Verification code",
    verifySubmit: "Confirm and open",
    verifyResend: "Send a new code",
    verifyHint:
      "Three wrong attempts end a code. If you did not expect this, close the page — nothing opens without the code.",
    refusedTitle: "This link cannot be opened",
    refusedFallback: "The link may have expired, or it may have been revoked.",
    refusedHint: "Links expire, and the person who sent it can always send a new one.",
    whyTitle: "Why you can see this",
    whyBody: (ownerName) =>
      `${ownerName} chose, in advance, to share these items with you if their check-ins stopped. Their emergency release workflow completed after a period with no recent activity on their account. That is all LegacyVault knows — it is not a statement about ${ownerName}.`,
    authorizedBy: "Authorized by",
    authorizedValue: (ownerName) => `${ownerName}, in advance`,
    releasedLabel: "Released",
    accessUntilLabel: "Access until",
    whyFooter: (ownerName, verified) =>
      `Status: released${verified ? ", identity confirmed by code" : ""}. Only the items below were included; nothing else in ${ownerName}'s vault is visible to you.`,
    documentsTitle: "Documents",
    openBtn: "Open",
    decryptBtn: "Decrypt",
    videosTitle: "Video messages",
    videoFallbackSubtitle: "A message recorded for you",
    playBtn: "Play",
    assetsTitle: "Assets",
    assetsNote: "Account numbers, credentials and recovery details are never shown here.",
    planSectionsTitle: "Plan sections",
    planAvailable: "From the finalized plan",
    planIncomplete: "Not completed",
    readBtn: "Read",
    signOutBtn: "Sign out of this link",
    signedOutMessage: "You have been signed out. Open your link again to come back.",
  },
  hi: {
    languageLabel: "भाषा",
    hello: (name) => `नमस्ते ${name},`,
    grantLabel: {
      DIRECT_SHARE: "ने ये विवरण सीधे आपके साथ साझा किए हैं",
      DMS_RELEASE: "ने ये विवरण आप तक पहुँचाने की व्यवस्था की थी",
      EMERGENCY_ACCESS: "ने आपको इनकी आपातकालीन पहुँच दी है",
    },
    readOnlyUntil: (dt) => `केवल पढ़ने की अनुमति — ${dt} तक उपलब्ध।`,
    verifyTitle: "अपनी पहचान की पुष्टि करें",
    verifyBody: (sentTo, exp) =>
      `यह लिंक आपातकालीन रिलीज़ के अंतर्गत साझा किया गया है। कुछ भी खुलने से पहले ${sentTo} पर भेजा गया 6 अंकों का कोड दर्ज करें। यह ${exp} पर समाप्त होगा।`,
    verifyCodeLabel: "सत्यापन कोड",
    verifySubmit: "पुष्टि करें और खोलें",
    verifyResend: "नया कोड भेजें",
    verifyHint:
      "तीन गलत प्रयासों के बाद कोड अमान्य हो जाता है। यदि आपको इसकी अपेक्षा नहीं थी, तो पेज बंद कर दें।",
    refusedTitle: "यह लिंक खोला नहीं जा सकता",
    refusedFallback: "लिंक की अवधि समाप्त हो गई है, या इसे रद्द कर दिया गया है।",
    refusedHint: "लिंक की समय-सीमा होती है; भेजने वाले व्यक्ति से नया लिंक मांगा जा सकता है।",
    whyTitle: "आप यह क्यों देख पा रहे हैं",
    whyBody: (ownerName) =>
      `${ownerName} ने पहले से तय किया था कि यदि उनका नियमित चेक-इन रुक जाए, तो ये आइटम आपके साथ साझा किए जाएं। खाते में हाल की गतिविधि न होने पर यह रिलीज़ प्रक्रिया पूरी हुई।`,
    authorizedBy: "अनुमोदित",
    authorizedValue: (ownerName) => `${ownerName} (पूर्व-निर्धारित)`,
    releasedLabel: "रिलीज़ समय",
    accessUntilLabel: "पहुँच अवधि",
    whyFooter: (ownerName, verified) =>
      `स्थिति: रिलीज़${verified ? ", कोड द्वारा सत्यापित" : ""}। केवल नीचे दिए गए आइटम साझा हैं; ${ownerName} के वॉल्ट की अन्य जानकारी गुप्त रहती है।`,
    documentsTitle: "दस्तावेज़",
    openBtn: "खोलें",
    decryptBtn: "डिक्रिप्ट करें",
    videosTitle: "वीडियो संदेश",
    videoFallbackSubtitle: "आपके लिए रिकॉर्ड किया गया संदेश",
    playBtn: "चलाएँ",
    assetsTitle: "संपत्ति विवरण",
    assetsNote: "खाता संख्या, पासवर्ड और रिकवरी विवरण यहाँ कभी नहीं दिखाए जाते।",
    planSectionsTitle: "योजना अनुभाग",
    planAvailable: "अंतिम योजना से",
    planIncomplete: "अपूर्ण",
    readBtn: "पढ़ें",
    signOutBtn: "इस लिंक से साइन आउट करें",
    signedOutMessage: "आप साइन आउट हो चुके हैं। वापस देखने के लिए अपना लिंक दोबारा खोलें।",
  },
  hinglish: {
    languageLabel: "Language",
    hello: (name) => `Hello ${name},`,
    grantLabel: {
      DIRECT_SHARE: "ne ye details aapke saath directly share ki hain",
      DMS_RELEASE: "ne pehle se set kiya tha ki ye details aap tak pahunchein",
      EMERGENCY_ACCESS: "ne aapko in cheezon ka emergency access diya hai",
    },
    readOnlyUntil: (dt) => `Sirf read-only access hai — ${dt} tak open rahega.`,
    verifyTitle: "Apni identity confirm karein",
    verifyBody: (sentTo, exp) =>
      `Ye link emergency release ke through share hua hai. Kuch bhi open hone se pehle ${sentTo} par bheja gaya 6-digit code enter karein. Ye ${exp} par expire hoga.`,
    verifyCodeLabel: "Verification code",
    verifySubmit: "Confirm karein aur kholein",
    verifyResend: "Naya code bhejein",
    verifyHint:
      "3 galat attempts ke baad code band ho jata hai. Agar aapko ye link expected nahi tha to page band kar dein.",
    refusedTitle: "Ye link open nahi ho sakta",
    refusedFallback: "Ho sakta hai ye link expire ho gaya ho ya revoke kar diya gaya ho.",
    refusedHint: "Links ki expiry hoti hai — aap owner se naya link maang sakte hain.",
    whyTitle: "Aapko ye kyun dikh raha hai",
    whyBody: (ownerName) =>
      `${ownerName} ne pehle hi select kiya tha ki agar unka scheduled check-in ruk jaye, to ye items aapko milein. Account par check-in na hone ke baad ye workflow complete hua.`,
    authorizedBy: "Authorized by",
    authorizedValue: (ownerName) => `${ownerName} (pehle se set)`,
    releasedLabel: "Release hua",
    accessUntilLabel: "Access valid hai",
    whyFooter: (ownerName, verified) =>
      `Status: released${verified ? ", code se verified" : ""}. Sirf neeche diye gaye items hi visible hain — ${ownerName} ke vault ki baaki details hidden hain.`,
    documentsTitle: "Documents",
    openBtn: "Open karein",
    decryptBtn: "Decrypt karein",
    videosTitle: "Video messages",
    videoFallbackSubtitle: "Aapke liye record kiya gaya video message",
    playBtn: "Play karein",
    assetsTitle: "Assets",
    assetsNote: "Account numbers, passwords aur recovery details yahan kabhi show nahi hote.",
    planSectionsTitle: "Will / Plan sections",
    planAvailable: "Finalized plan se",
    planIncomplete: "Incomplete",
    readBtn: "Padhein",
    signOutBtn: "Is link se sign out karein",
    signedOutMessage:
      "Aap sign out ho gaye hain. Dobara dekhne ke liye apna link phir se open karein.",
  },
};
