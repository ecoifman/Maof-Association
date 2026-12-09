// Strings are copied verbatim from the previous hand-written page (they were reviewed).
export type Lang = 'he' | 'en'
export const I18N: Record<Lang, Record<string, string>> = {
  he: {
    tagline: 'שליטה בכל המשקפות ממקום אחד', normalMode: 'החזר לשימוש רגיל', normalModeTip: 'מדליק את המסכים ומחזיר את המשקפות לשימוש רגיל',
    tabVideos: 'סרטונים', tabApps: 'אפליקציות ומשחקים', addVideo: 'הוסף סרטון', addApp: 'הוסף אפליקציה',
    ytLink: 'קישור לסרטון YouTube', nameOptional: 'שם (לא חובה)', nameFromYT: 'יילקח מיוטיוב', addToList: 'הוסף לרשימה',
    selected: 'נבחר:', playAll: 'הפעל בכל המשקפות', restart: 'התחל מהתחלה', stop: 'עצור והחשך',
    videoHint: 'בסוף סרטון המסך מחשיך לבד.', installedApp: 'אפליקציה שמותקנת במשקפות', displayName: 'שם להצגה',
    duration: 'דקות:', launchAll: 'הפעל אצל כולם', closeAll: 'סגור אצל כולם',
    appHint: 'האפליקציה נפתחת בכל המשקפות. בתוך המשחק המשתתפים פועלים בעצמם. גבול המשחק נשאר פעיל.',
    headsets: 'משקפות', liveView: 'תצוגה חיה', refresh: 'רענן',
    countNone: 'אין משקפות', count: '{on} מתוך {all} מחוברות',
    emptyVideos: 'הרשימה ריקה. הוסף סרטון ראשון למטה.', emptyApps: 'עדיין אין אפליקציות. הוסף אחת למטה.',
    noMoreApps: 'לא נמצאו אפליקציות נוספות במשקפות המחוברות', onHeadsets: '{n} משקפות',
    runningNow: 'פועל עכשיו:', closesIn: 'נסגר בעוד {t}',
    connected: 'מחוברת', offline: 'לא מחוברת', battery: 'סוללה',
    v_playing: 'מנגן', v_paused: 'מושהה', v_buffering: 'טוען', v_stopped: 'נעצר', v_open: 'YouTube פתוח', v_closed: 'ממתינה',
    v_finished: 'סיים לצפות', v_in_app: 'בתוך האפליקציה', v_left_app: 'יצא מהאפליקציה',
    addHeadset: 'הוספת משקפת', addHeadsetHelp: 'חבר משקפת אחת בכבל USB, לחץ, וחכה לאישור לפני שתנתק.',
    headsetName: 'שם (לא חובה)', addHeadsetBtn: 'הוסף משקפת מחוברת בכבל',
    remove: 'הסר', confirmRemove: 'להסיר את "{n}" מהרשימה?',
    pickVideo: 'הוסף סרטון לרשימה ובחר אותו', pickApp: 'הוסף אפליקציה לרשימה ובחר אותה', noAppChoice: 'אין אפליקציה לבחירה. ודא שהמשקפות מחוברות ולחץ רענן',
    sending: 'שולח את "{n}" למשקפות…', restarting: 'מפעיל מחדש מההתחלה…', stopping: 'עוצר…', releasing: 'מחזיר למצב רגיל…',
    launching: 'מפעיל את "{n}"…', closing: 'סוגר את האפליקציה…', adding: 'מוסיף לרשימה…', connecting: 'מחבר את המשקפת… אל תנתק את הכבל',
    d_play: 'הסרטון הופעל', d_restart: 'הסרטון הופעל מההתחלה', d_stop: 'נעצר', d_release: 'חזרה למצב רגיל', d_launch: 'האפליקציה הופעלה', d_close: 'האפליקציה נסגרה',
    doneAll: '{d} ב-{ok} משקפות', donePart: '{d} ב-{ok} מתוך {all} משקפות. בדוק את המסומנות באדום',
    added: '"{n}" נוסף לרשימה', headsetAdded: '"{n}" נוספה. אפשר לנתק את הכבל.',
    editList: 'עריכה', editDone: 'סיום עריכה', guideTitle: 'שלושה צעדים להפעלה ראשונה',
    guide1: 'חבר משקפת בכבל USB והוסף אותה', guide2: 'הוסף סרטון או אפליקציה לרשימה', guide3: 'בחר מהרשימה ולחץ על כפתור ההפעלה',
    noLimit: 'ללא הגבלה', cancel: 'ביטול', close: 'סגור', retryFailed: 'נסה שוב אצלן', removeHeadset: 'הסר את המשקפת מהרשימה',
    restartHere: 'התחל מהתחלה במשקפת הזו', playHere: 'הפעל כאן: {n}', stopHere: 'עצור והחשך במשקפת הזו', launchHere: 'פתח כאן שוב: {n}', closeHere: 'סגור את האפליקציה במשקפת הזו',
    statLive: '{n} פעילות', statWarn: '{n} דורשות טיפול', nowPlaying: 'מנגן:', failedTitle: '{n} משקפות לא הגיבו', failedOne: 'משקפת אחת לא הגיבה',
    offlineHelp: 'לא עונה. ודא שהיא דולקת; אם כובתה, חבר בכבל והוסף שוב', lowBattery: 'סוללה נמוכה',
    cfStopT: 'לעצור אצל כולם?', cfStopB: 'הסרטון ייסגר והמסכים יוחשכו בכל המשקפות.', cfStopY: 'עצור אצל כולם',
    cfRestartT: 'להתחיל מהתחלה אצל כולם?', cfRestartB: 'הסרטון יתחיל מחדש בכל המשקפות, גם אצל מי שבאמצע.', cfRestartY: 'התחל מהתחלה',
    cfCloseT: 'לסגור את האפליקציה אצל כולם?', cfCloseB: 'המשחק ייסגר מיד בכל המשקפות.', cfCloseY: 'סגור אצל כולם',
    cfRemoveT: 'להסיר מהרשימה?', cfRemoveY: 'הסר',
    noServer: 'אין תקשורת עם התוכנה. ודא שהחלון של vr-control פתוח', error: 'שגיאה',
  },
  en: {
    tagline: 'Every headset, one control room', normalMode: 'Return to normal use', normalModeTip: 'Turns the screens on and returns the headsets to ordinary use',
    tabVideos: 'Videos', tabApps: 'Apps & games', addVideo: 'Add a video', addApp: 'Add an app',
    ytLink: 'YouTube video link', nameOptional: 'Name (optional)', nameFromYT: 'Taken from YouTube', addToList: 'Add to list',
    selected: 'Selected:', playAll: 'Play on all headsets', restart: 'Restart', stop: 'Stop & go dark',
    videoHint: 'When a video ends, the screen goes dark by itself.', installedApp: 'App installed on the headsets', displayName: 'Display name',
    duration: 'Minutes:', launchAll: 'Launch for everyone', closeAll: 'Close for everyone',
    appHint: 'The app opens on every headset. Inside the game, players act on their own. The play boundary stays on.',
    headsets: 'Headsets', liveView: 'Live view', refresh: 'Refresh',
    countNone: 'No headsets', count: '{on} of {all} connected',
    emptyVideos: 'The list is empty. Add your first video below.', emptyApps: 'No apps yet. Add one below.',
    noMoreApps: 'No other apps found on the connected headsets', onHeadsets: '{n} headsets',
    runningNow: 'Running now:', closesIn: 'closes in {t}',
    connected: 'Connected', offline: 'Offline', battery: 'Battery',
    v_playing: 'Playing', v_paused: 'Paused', v_buffering: 'Loading', v_stopped: 'Stopped', v_open: 'YouTube open', v_closed: 'Standing by',
    v_finished: 'Finished', v_in_app: 'In the app', v_left_app: 'Left the app',
    addHeadset: 'Add a headset', addHeadsetHelp: 'Plug in one headset by USB cable, press the button, and wait for confirmation before unplugging.',
    headsetName: 'Name (optional)', addHeadsetBtn: 'Add the plugged-in headset',
    remove: 'Remove', confirmRemove: 'Remove "{n}" from the list?',
    pickVideo: 'Add a video to the list and select it', pickApp: 'Add an app to the list and select it', noAppChoice: 'No app to choose. Check the headsets are connected and press Refresh',
    sending: 'Sending "{n}" to the headsets…', restarting: 'Restarting from the beginning…', stopping: 'Stopping…', releasing: 'Returning to normal mode…',
    launching: 'Launching "{n}"…', closing: 'Closing the app…', adding: 'Adding to the list…', connecting: 'Connecting the headset… keep the cable plugged in',
    d_play: 'Video started', d_restart: 'Video restarted', d_stop: 'Stopped', d_release: 'Back to normal mode', d_launch: 'App launched', d_close: 'App closed',
    doneAll: '{d} on {ok} headsets', donePart: '{d} on {ok} of {all} headsets. Check the ones marked in red',
    added: '"{n}" added to the list', headsetAdded: '"{n}" added. You can unplug the cable.',
    editList: 'Edit', editDone: 'Done editing', guideTitle: 'Three steps to your first session',
    guide1: 'Plug a headset in by USB cable and add it', guide2: 'Add a video or an app to the list', guide3: 'Pick it from the list and press the play button',
    noLimit: 'No limit', cancel: 'Cancel', close: 'Close', retryFailed: 'Retry on those', removeHeadset: 'Remove this headset from the list',
    restartHere: 'Restart on this headset', playHere: 'Play here: {n}', stopHere: 'Stop & go dark on this headset', launchHere: 'Reopen here: {n}', closeHere: 'Close the app on this headset',
    statLive: '{n} active', statWarn: '{n} need attention', nowPlaying: 'Playing:', failedTitle: '{n} headsets did not respond', failedOne: 'One headset did not respond',
    offlineHelp: 'Not responding. Check it is on; if it was powered off, plug in the cable and add it again', lowBattery: 'Low battery',
    cfStopT: 'Stop for everyone?', cfStopB: 'The video closes and every screen goes dark.', cfStopY: 'Stop for everyone',
    cfRestartT: 'Restart for everyone?', cfRestartB: 'The video starts over on every headset, including those mid-way.', cfRestartY: 'Restart',
    cfCloseT: 'Close the app for everyone?', cfCloseB: 'The game closes at once on every headset.', cfCloseY: 'Close for everyone',
    cfRemoveT: 'Remove from the list?', cfRemoveY: 'Remove',
    noServer: 'Cannot reach the program. Make sure the vr-control window is open', error: 'Error',
  },
}

type Rule = [RegExp, string | ((...m: string[]) => string)]
// The program answers in Hebrew; these turn its messages into English.
export const SERVER_EN: Rule[] = [
  [/^הסרטון נשלח$/, 'Video sent'], [/^נעצר$/, 'Stopped'], [/^חזרה למצב רגיל$/, 'Back to normal mode'],
  [/^הסרטון הופעל מההתחלה$/, 'Restarted from the beginning'], [/^האפליקציה הופעלה$/, 'App launched'], [/^האפליקציה נסגרה$/, 'App closed'],
  [/^המשקפת לא עונה.*$/, 'Headset not responding (off, off the network, or it needs the cable again)'],
  [/^הכתובת של המשקפת השתנתה.*$/, 'This headset\'s address changed. Plug it in by cable and press "Add headset"'],
  [/^המשקפת החזירה שגיאה: (.*?)( \(בפקודה: (.*)\))?$/, (_m, e, _g, c) => 'The headset returned an error: ' + e + (c ? ' (command: ' + c + ')' : '')],
  [/^שגיאה: (.*?)( \(בפקודה: (.*)\))?$/, (_m, e, _g, c) => 'Error: ' + e + (c ? ' (command: ' + c + ')' : '')],
  [/^זה לא נראה כמו קישור.*$/, 'That does not look like a YouTube video link. Paste one like https://www.youtube.com/watch?v=... or https://youtu.be/...'],
  [/^לא הוזן קישור לסרטון$/, 'No video link was entered'],
  [/^עדיין לא נוספו משקפות.*$/, 'No headsets yet. Plug one in by cable and press "Add headset"'],
  [/^הסרטון כבר ברשימה בשם "(.*)"$/, 'This video is already on the list as "$1"'],
  [/^האפליקציה כבר ברשימה בשם "(.*)"$/, 'This app is already on the list as "$1"'],
  [/^האפליקציה לא ברשימה.*$/, 'That app is not on the list. Add it first'],
  [/^שם האפליקציה לא תקין.*$/, 'Invalid app name. Choose an app from the list'],
  [/^המשקפת מחוברת אבל לא אישרה.*$/, 'The headset is plugged in but has not approved this computer. Put it on, tick "Always allow from this computer", approve "Allow USB debugging", then try again'],
  [/^לא נמצאה משקפת מחוברת בכבל.*$/, 'No headset found on a USB cable. Check it is on, in developer mode, and on a cable that carries data'],
  [/^מחוברות כמה משקפות בכבל.*$/, 'Several headsets are plugged in. Leave only one and try again'],
  [/^המשקפת לא מחוברת ל-WiFi.*$/, 'The headset is not on WiFi. Connect it to the same network as this computer and try again'],
  [/^כבר יש משקפת בשם "(.*)".*$/, 'There is already a headset named "$1". Choose another name'],
  [/^המשקפת נמצאה \((.*)\) אבל החיבור האלחוטי נכשל.*$/, 'Headset found ($1) but the wireless connection failed. Check both are on the same WiFi and the network allows devices to talk to each other'],
  [/^השם ארוך מדי$/, 'The name is too long'], [/^(הסרטון|האפליקציה|המשקפת) לא נמצא(ה)? ברשימה$/, 'Not found on the list'],
]

let lang: Lang = localStorage.getItem('vr-lang') === 'en' ? 'en' : 'he'
export function getLang(): Lang {
  return lang
}
export function setLangValue(l: Lang) {
  lang = l
}

export function t(key: string, vars?: Record<string, string | number>): string {
  let s = I18N[lang][key] ?? I18N.he[key] ?? key
  for (const k in vars || {}) s = s.replace('{' + k + '}', String(vars![k]))
  return s
}

/** Translates a Hebrew message from the program when the page is in English. */
export function srv(msg: string | undefined): string {
  if (lang !== 'en' || !msg) return msg || ''
  for (const [re, to] of SERVER_EN) if (re.test(msg)) return msg.replace(re, to as string)
  return msg
}
