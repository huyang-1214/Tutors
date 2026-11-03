// The home pages' and Session management's own text: the heroes, the new-Session form, saving a Page set, the lists,
// the Sessions folder bar, Delete and Restore, and the Session name rules' messages.
import { documentTypeLabels, unsupportedTypeProblem } from "../fileTypes";
import type { Language, Mode } from "../schemas";
import type { Reach } from "../webLinks";

// What a crawl that stopped at the limit checked: every item counted, those listed, those the same as another, and
// those that failed.
export type CheckedPages = { checked: number; listed: number; duplicates: number; failed: number };

// The Reaches' names, and how many clicks away Linked from this page goes: "2 clicks".
const enReaches = { under: "Under this address", linked: "Linked from this page" };
const enClicks = (clicks: number): string => `${clicks} ${clicks === 1 ? "click" : "clicks"}`;
const zhReaches = { under: "此地址下的网页", linked: "此网页链接到的网页" };
const zhClicks = (clicks: number): string => `${clicks} 次点击以内`;

const en = {
  // The Session name rules' messages, shown live in the new-Session form and sent by the server.
  nameRules: {
    empty: "Give the Session a name.",
    tooLong: (max: number): string => `Keep the name to ${max} characters or fewer.`,
    startsWithSpace: "The name can't start with a space.",
    endsWithSpaceOrDot: "The name can't end with a space or a dot.",
    characters: "Use only letters, digits, spaces and - _ . · ( )",
    reserved: (name: string): string => `“${name}” is reserved by Windows. Choose another name.`,
    taken: (name: string): string => `A Session called “${name}” already exists in this folder.`,
    // Another request took the name between the server's check and its write.
    takenJustNow: "That name is taken.",
    // A folder copied in by ↺ Restore keeps its own name, so that name must pass the rules.
    folderName: (name: string, problem: string): string =>
      `The folder name “${name}” can't be a Session's name. ${problem}`,
  },
  // Delete and Restore say this when no answer came.
  unreachable: "Couldn't reach the server.",

  heroTitle: "What do you want to understand today?",
  copyHeroTitle: "Copy as new session",
  heroSubtitles: {
    grill: "Drop your documents, say what matters, and Grill will question you until it sticks.",
    learn: "Drop your documents, say what matters, and Learn will teach you each key idea in a short lesson.",
  } satisfies Record<Mode, string>,
  homeLoadFailed: "Couldn't reach the Learn & Grill server. Is it running?",
  prefillFailed: (name: string, problem: string): string => `Couldn't load “${name}” to copy: ${problem}`,

  // The Welcome page the app opens on: a card per Mode, then the Sessions to continue, or how it works before any.
  welcome: {
    title: "Tutors",
    tagline: "Understand your documents, with Claude.",
    modeCards: {
      learn: "Short lessons on each key idea, each ending with a quick quiz.",
      grill: "Questions until each key idea sticks, from warm-up to grill level.",
    } satisfies Record<Mode, string>,
    newSession: { learn: "＋ New Learn session", grill: "＋ New Grill session" } satisfies Record<Mode, string>,
    continueHeading: "Continue",
    allSessions: { learn: "All Learn sessions", grill: "All Grill sessions" } satisfies Record<Mode, string>,
    howItWorks: "How it works",
    steps: [
      "Drop your documents, or add pages from a web link.",
      "Say what matters: what to focus on, why, and how deep.",
      "Learn with short lessons, or let Grill question you until it sticks.",
    ],
  },

  form: {
    // Around the original's name, in bold.
    copyingBefore: "⧉ Copying ",
    copyingAfter: ". The original session is untouched; change anything before Start.",
    dropHere: "Drop documents here",
    releaseToAdd: "Release to add",
    browse: (types: string): string => `or click to browse · ${types}`,
    chooseDocuments: "Choose documents",
    unsupported: (fileName: string): string => `${fileName}: ${unsupportedTypeProblem}`,
    emptyFile: "This file is empty.",
    unreadableFile: "Couldn't read this file.",
    sameContent: (fileName: string, sameAs: string): string =>
      `${fileName} has the same content as ${sameAs}, so it was left out.`,
    checking: "checking…",
    alreadyConverted: "✓ already converted",
    willBeConverted: "will be converted",
    remove: "remove",
    nameLabel: "Session name",
    nameHint: "· also the folder name",
    namePlaceholder: "e.g. Media granularity · client prep",
    directionsLabel: "Directions",
    directionsHint: "· what to focus on, why, and how deep",
    directionsPlaceholder:
      "e.g. I present this to the client next week. Focus on why we shrink split-level coefficients, without maths jargon.",
    lockNote: "Name, documents and directions lock once you start.",
    start: "Start →",
    saving: "Saving your documents…",
    converting: (converting: number, reusing: number): string => {
      const newFiles = `Converting ${converting} new ${converting === 1 ? "file" : "files"}`;
      return reusing === 0 ? `${newFiles}…` : `${newFiles}, reusing ${reusing}…`;
    },
  },

  // The Web link row under the drop box, and the found pages in the Documents list.
  webLink: {
    heading: "🌐 Add pages from a link:",
    addressLabel: "Web link",
    addressPlaceholder: "https://example.com/guide/",
    // Around the page limit's field: "up to [50] pages".
    upTo: "up to",
    pages: "pages",
    maxPagesLabel: "Most pages to find",
    maxPagesProblem: (max: number): string => `The page limit is a whole number from 1 to ${max}.`,
    // The link's Reach, and for Linked from this page how many clicks away: "Linked from this page [2] clicks".
    reachLabel: "Reach",
    reaches: enReaches,
    clicksLabel: "Clicks away",
    clicks: "clicks",
    // A Copy's link's Reach, as it will be found again.
    reachOf: (reach: Reach, clicks: number): string =>
      reach === "under" ? enReaches.under : `${enReaches.linked}, ${enClicks(clicks)}`,
    find: "Find pages",
    findAgain: "Find pages again…",
    // A Copy's link, not found again yet.
    copiedLink: "from the copied session; find its pages again for the site's latest content",
    found: (count: number): string => `Found ${count} ${count === 1 ? "page" : "pages"}…`,
    // Right after "Found 12 pages…" (so with its own space) once the crawl reads pages built by JavaScript in the
    // browser.
    readingWithBrowser: " (reading with the browser, this is slower)",
    cancel: "Cancel",
    // What a crawled link reaches: Under this address, the folder's address; Linked from this page, the link and its
    // clicks.
    pagesUnder: (folder: string): string => `Pages under ${folder}`,
    pagesLinkedFrom: (link: string, clicks: number): string => `Pages linked from ${link} (${enClicks(clicks)})`,
    // Under this address found only the start page; the button crawls the link again with Linked from this page.
    onlyStartPage: "Nothing found under this address.",
    findLinkedInstead: "Find linked pages instead",
    // The limit counts every page checked: listed, the same as another (left out), or failed (listed with its problem).
    stoppedAtLimit: ({ checked, listed, duplicates, failed }: CheckedPages): string =>
      `Stopped after checking ${checked} ${checked === 1 ? "page" : "pages"}: ` +
      [
        `${listed} listed`,
        ...(duplicates === 0 ? [] : [`${duplicates} the same as another`]),
        ...(failed === 0 ? [] : [`${failed} failed`]),
      ].join(", "),
    cancelled: "cancelled; the pages found by then are kept",
    alreadyListed: (count: number): string =>
      count === 1
        ? "1 page found is already in the list, so it was left out."
        : `${count} pages found are already in the list, so they were left out.`,
    // The events stream was lost (the server restarted, say).
    lostCrawl: "Lost track of the crawl. Find the pages again.",
    alreadyFetched: "✓ already fetched",
    newlyFetched: "newly fetched",
    words: (count: number): string => `${count.toLocaleString("en-US")} ${count === 1 ? "word" : "words"}`,
    nothingReadable: "Nothing readable here; it may need a login or JavaScript.",
    // A crawl's pages needed the browser, and neither Edge nor Chrome was found.
    noBrowser: "Install Microsoft Edge or Google Chrome to read pages like this.",
    // The words of the Documents and ticked pages Start would send; a dropped file's and a PDF's aren't counted.
    total: (words: number, uncounted: number): string =>
      `In all: ${words.toLocaleString("en-US")} ${words === 1 ? "word" : "words"}` +
      (uncounted === 0 ? "" : `, plus ${uncounted} ${uncounted === 1 ? "file" : "files"} not counted`),
    tooMuch: "⚠ Claude may not read all of this; untick some pages.",
  },

  // Saving found pages to a folder as a Page set: the "Save pages from a link" dialog, opened from the Welcome page and
  // the new-Session form; and adding a Page set to the form.
  pageSet: {
    saveFromLink: "💾 Save pages from a link…",
    dialogTitle: "Save pages from a link",
    dialogNote:
      "Find a link's pages, tick the ones to keep, and save them to a folder as a Page set. No session is made.",
    // The same dialog opened from the new-Session form, where the Page set saved joins the form's Documents.
    dialogNoteInForm:
      "Find a link's pages, tick the ones to keep, and save them to a folder as a Page set. It then joins this session's documents.",
    saveToFolder: "💾 Save to a folder…",
    folderLabel: "Folder for the Page set",
    folderPlaceholder: "D:\\Study\\Databricks",
    browse: "📂 Browse…",
    save: "Save",
    saving: "Saving…",
    saved: (count: number, folder: string): string => `Saved ${count} ${count === 1 ? "page" : "pages"} to ${folder}`,
    // Saved into a Page set already there.
    savedInto: (added: number, replaced: number): string =>
      `${added} new, ${replaced} updated; the Page set's other pages are kept`,
    openFolder: "📂 Open folder",
    // Adding a Page set's pages to the new-Session form: the button under the link row, the row it opens (its folder,
    // typed, or chosen with Browse, as for saving), and what each page shows.
    add: "📂 Add a Page set…",
    addLabel: "Page set to add",
    addFolder: "Add",
    fromPageSet: (name: string): string => `from Page set ${name}`,
    // An added Page set's row, its pages folded away: how many are ticked, and how many can't be used (missing or
    // unreadable); the button showing or hiding them.
    pagesTicked: (ticked: number, total: number): string =>
      ticked === total ? `${total} ${total === 1 ? "page" : "pages"}` : `${ticked} of ${total} pages ticked`,
    unusable: (count: number): string => `${count} can't be used`,
    showPages: "▸ Show pages",
    hidePages: "▾ Hide pages",
  },

  lists: {
    continue: "▶ Continue ",
    recentSessions: "Recent sessions",
    restore: "↺ Restore",
    noSessions: "No sessions yet.",
    copy: "⧉ copy",
    delete: "🗑 delete",
    damaged: " damaged: ",
    otherModePicker: {
      grill: "Or grill a session you began in Learn",
      learn: "Or learn a session you began in Grill",
    } satisfies Record<Mode, string>,
    startMode: { grill: "🔥 Start Grill", learn: "📘 Start Learn" } satisfies Record<Mode, string>,
    finished: "Finished",
    reading: "Reading",
    inProgress: "In progress",
    readingDocuments: "Reading documents",
    learnBriefing: "Learn: Briefing",
    learnLessons: (done: number, count: number): string => `Learn ${done}/${count} lessons`,
    learnFinished: "finished",
    grillBriefing: "Grill: Briefing",
    grillRound: (round: number, understood: number, count: number): string =>
      `Grill Round ${round} · ${understood}/${count} understood`,
  },

  restore: {
    title: "↺ Restore a session",
    // Around the Sessions folder's path.
    foldersBefore: "Session folders in ",
    foldersAfter: " that aren't in the list:",
    listFailed: "Couldn't list the removed sessions.",
    none: "None. Deleted folders can't be restored.",
    understood: (understood: number, count: number): string => `${understood}/${count} understood`,
    restore: "Restore",
    fromFolder: "Or restore from another folder",
    fromFolderHint: " · e.g. a backup",
    folderPlaceholder: "D:\\backup\\Media granularity",
    copiedNote: "It is copied into the sessions folder and continues in a fresh Claude conversation.",
  },

  delete: {
    title: (title: string): string => `Delete “${title}”?`,
    // Around the folder's path.
    alsoFolderBefore: "Also delete the session folder ",
    alsoFolderAfter: "?",
    keep: "No, keep the folder.",
    keepDetail: " The session leaves the list; ↺ Restore brings it back with all its progress.",
    deleteFolder: "Yes, delete the folder",
    deleteFolderDetail:
      " and every file in it (copied documents, converted files, answers, summary) plus its Claude conversation. ",
    cantUndo: "This can't be undone.",
    originalsSafe: "Your original files and the conversion cache are never touched.",
    deleteFolderButton: "🗑 Delete folder and session",
    removeButton: "Remove from list",
  },

  folderBar: {
    label: "📁 Sessions folder:",
    addFolder: "＋ Add folder…",
    remove: "Remove from list",
    removeTitle: "Forget this folder here; the folder and its Sessions stay on disk",
    pathLabel: "The folder's full path",
    pathPlaceholder: "D:\\Study\\Sessions",
    browse: "📂 Browse…",
    addAndOpen: "Add and open",
  },
};

const zh: HomeStrings = {
  nameRules: {
    empty: "给会话起个名字。",
    tooLong: (max) => `名字不能超过 ${max} 个字符。`,
    startsWithSpace: "名字不能以空格开头。",
    endsWithSpaceOrDot: "名字不能以空格或句点结尾。",
    characters: "只能使用字母、汉字、数字、空格以及 - _ . · ( )",
    reserved: (name) => `“${name}”是 Windows 的保留名称，请换一个名字。`,
    taken: (name) => `这个文件夹里已经有名为“${name}”的会话了。`,
    takenJustNow: "这个名字已被占用。",
    folderName: (name, problem) => `文件夹名“${name}”不能用作会话名称。${problem}`,
  },
  unreachable: "连接不上服务器。",

  heroTitle: "今天你想弄懂什么？",
  copyHeroTitle: "复制为新会话",
  heroSubtitles: {
    grill: "放入你的文档，说明哪些内容重要，考问会不断向你提问，直到你真正记住。",
    learn: "放入你的文档，说明哪些内容重要，学习会用一节节短课讲解每个关键概念。",
  },
  homeLoadFailed: "连接不上 Learn & Grill 服务器。它在运行吗？",
  prefillFailed: (name, problem) => `无法载入“${name}”来复制：${problem}`,

  welcome: {
    title: "Tutors",
    tagline: "借助 Claude，弄懂你的文档。",
    modeCards: {
      learn: "用一节节短课讲解每个关键概念，每课最后有一个小测验。",
      grill: "从热身级到考问级不断向你提问，直到每个关键概念都真正记住。",
    },
    newSession: { learn: "＋ 新建学习会话", grill: "＋ 新建考问会话" },
    continueHeading: "继续",
    allSessions: { learn: "全部学习会话", grill: "全部考问会话" },
    howItWorks: "使用方法",
    steps: [
      "放入你的文档，或从网页链接添加网页。",
      "说明哪些内容重要：侧重什么、为什么、学到多深。",
      "用短课学习，或者让考问不断向你提问，直到你真正记住。",
    ],
  },

  form: {
    copyingBefore: "⧉ 正在复制 ",
    copyingAfter: "。原会话不会改动；开始之前可以修改任何内容。",
    dropHere: "把文档拖到这里",
    releaseToAdd: "松开即可添加",
    browse: (types) => `或点击选择文件 · ${types}`,
    chooseDocuments: "选择文档",
    unsupported: (fileName) =>
      `${fileName}：只支持 ${documentTypeLabels.slice(0, -1).join("、")} 和 ${documentTypeLabels.at(-1)} 文件`,
    emptyFile: "这个文件是空的。",
    unreadableFile: "无法读取这个文件。",
    sameContent: (fileName, sameAs) => `${fileName} 与 ${sameAs} 内容相同，已略过。`,
    checking: "检查中…",
    alreadyConverted: "✓ 已转换过",
    willBeConverted: "将会转换",
    remove: "移除",
    nameLabel: "会话名称",
    nameHint: "· 也是文件夹名称",
    namePlaceholder: "例如：媒体粒度 · 客户准备",
    directionsLabel: "学习方向",
    directionsHint: "· 侧重什么、为什么、学到多深",
    directionsPlaceholder: "例如：下周我要给客户讲这份材料。重点讲清为什么要缩小分层系数，不要用数学术语。",
    lockNote: "开始后，名称、文档和学习方向都将锁定。",
    start: "开始 →",
    saving: "正在保存文档…",
    converting: (converting, reusing) =>
      reusing === 0 ? `正在转换 ${converting} 个新文件…` : `正在转换 ${converting} 个新文件，复用 ${reusing} 个…`,
  },

  webLink: {
    heading: "🌐 从链接添加网页：",
    addressLabel: "网址",
    addressPlaceholder: "https://example.com/guide/",
    upTo: "最多",
    pages: "个网页",
    maxPagesLabel: "最多查找的网页数",
    maxPagesProblem: (max) => `网页上限须是 1 到 ${max} 之间的整数。`,
    reachLabel: "范围",
    reaches: zhReaches,
    clicksLabel: "最多点击几次",
    clicks: "次点击以内",
    reachOf: (reach, clicks) => (reach === "under" ? zhReaches.under : `${zhReaches.linked}，${zhClicks(clicks)}`),
    find: "查找网页",
    findAgain: "重新查找网页…",
    copiedLink: "来自被复制的会话；重新查找可获取网站的最新网页",
    found: (count) => `已找到 ${count} 个网页…`,
    readingWithBrowser: "（正在用浏览器读取，会慢一些）",
    cancel: "取消",
    pagesUnder: (folder) => `${folder} 下的网页`,
    pagesLinkedFrom: (link, clicks) => `${link} 链接到的网页（${zhClicks(clicks)}）`,
    onlyStartPage: "这个地址下没有找到其他网页。",
    findLinkedInstead: "改为查找此网页链接到的网页",
    stoppedAtLimit: ({ checked, listed, duplicates, failed }) =>
      `检查了 ${checked} 个网页后停止：` +
      [
        `列出 ${listed} 个`,
        ...(duplicates === 0 ? [] : [`${duplicates} 个与其他网页相同`]),
        ...(failed === 0 ? [] : [`${failed} 个失败`]),
      ].join("，"),
    cancelled: "已取消；保留目前找到的网页",
    alreadyListed: (count) => `找到的网页中有 ${count} 个已在列表里，已略过。`,
    lostCrawl: "跟丢了这次查找。请重新查找网页。",
    alreadyFetched: "✓ 已抓取过",
    newlyFetched: "新抓取",
    words: (count) => `${count.toLocaleString("en-US")} 字`,
    nothingReadable: "这里没有可读的内容；可能需要登录或 JavaScript。",
    noBrowser: "安装 Microsoft Edge 或 Google Chrome 后才能读取这类网页。",
    total: (words, uncounted) =>
      `合计 ${words.toLocaleString("en-US")} 字` + (uncounted === 0 ? "" : `，另有 ${uncounted} 个文件未计入`),
    tooMuch: "⚠ Claude 可能读不完这么多内容；请取消勾选一些网页。",
  },

  pageSet: {
    saveFromLink: "💾 从链接保存网页…",
    dialogTitle: "从链接保存网页",
    dialogNote: "查找链接的网页，勾选要保留的，然后作为网页集保存到文件夹。不会创建会话。",
    dialogNoteInForm: "查找链接的网页，勾选要保留的，然后作为网页集保存到文件夹。保存后它会加入本会话的文档。",
    saveToFolder: "💾 保存到文件夹…",
    folderLabel: "网页集的文件夹",
    folderPlaceholder: "D:\\Study\\Databricks",
    browse: "📂 浏览…",
    save: "保存",
    saving: "正在保存…",
    saved: (count, folder) => `已把 ${count} 个网页保存到 ${folder}`,
    savedInto: (added, replaced) => `新增 ${added} 个，更新 ${replaced} 个；网页集里的其他网页都保留`,
    openFolder: "📂 打开文件夹",
    add: "📂 添加网页集…",
    addLabel: "要添加的网页集",
    addFolder: "添加",
    fromPageSet: (name) => `来自网页集 ${name}`,
    pagesTicked: (ticked, total) => (ticked === total ? `${total} 个网页` : `已勾选 ${ticked} 个，共 ${total} 个网页`),
    unusable: (count) => `${count} 个无法使用`,
    showPages: "▸ 显示网页",
    hidePages: "▾ 收起网页",
  },

  lists: {
    continue: "▶ 继续 ",
    recentSessions: "最近的会话",
    restore: "↺ 恢复",
    noSessions: "还没有会话。",
    copy: "⧉ 复制",
    delete: "🗑 删除",
    damaged: " 已损坏：",
    otherModePicker: {
      grill: "或者考问一个在学习中开始的会话",
      learn: "或者学习一个在考问中开始的会话",
    },
    startMode: { grill: "🔥 开始考问", learn: "📘 开始学习" },
    finished: "已完成",
    reading: "阅读中",
    inProgress: "进行中",
    readingDocuments: "正在阅读文档",
    learnBriefing: "学习：导读",
    learnLessons: (done, count) => `学习 ${done}/${count} 课`,
    learnFinished: "已完成",
    grillBriefing: "考问：导读",
    grillRound: (round, understood, count) => `考问第 ${round} 轮 · 已理解 ${understood}/${count}`,
  },

  restore: {
    title: "↺ 恢复会话",
    foldersBefore: "",
    foldersAfter: " 中不在列表里的会话文件夹：",
    listFailed: "无法列出已移除的会话。",
    none: "没有。已删除的文件夹无法恢复。",
    understood: (understood, count) => `已理解 ${understood}/${count}`,
    restore: "恢复",
    fromFolder: "或者从其他文件夹恢复",
    fromFolderHint: " · 例如备份",
    folderPlaceholder: "D:\\backup\\Media granularity",
    copiedNote: "它会被复制到会话文件夹，并在新的 Claude 对话中继续。",
  },

  delete: {
    title: (title) => `删除“${title}”？`,
    alsoFolderBefore: "同时删除会话文件夹 ",
    alsoFolderAfter: "？",
    keep: "不，保留文件夹。",
    keepDetail: "会话会从列表中移除；用 ↺ 恢复 可以连同全部进度找回。",
    deleteFolder: "是，删除文件夹",
    deleteFolderDetail: "及其中的所有文件（复制的文档、转换后的文件、回答、总结），以及它的 Claude 对话。",
    cantUndo: "此操作无法撤销。",
    originalsSafe: "你的原始文件和转换缓存都不会受影响。",
    deleteFolderButton: "🗑 删除文件夹和会话",
    removeButton: "从列表中移除",
  },

  folderBar: {
    label: "📁 会话文件夹：",
    addFolder: "＋ 添加文件夹…",
    remove: "从列表中移除",
    removeTitle: "只是不再在这里列出；文件夹和其中的会话仍保留在磁盘上",
    pathLabel: "文件夹的完整路径",
    pathPlaceholder: "D:\\Study\\Sessions",
    browse: "📂 浏览…",
    addAndOpen: "添加并打开",
  },
};

export type HomeStrings = typeof en;
export type NameRuleStrings = HomeStrings["nameRules"];
export const homeStrings: Record<Language, HomeStrings> = { en, zh };
