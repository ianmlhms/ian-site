import { client, session, onAuth } from './auth.js';
import { mountAccountButton, openAuthModal } from "./auth.js";
import { loadBackend } from "./inbox-backend.js?v=1";
import { disablePush, enablePush, pushState } from "./notify.js?v=45";
import {
  highlightMessage,
  renderAccounts,
  renderChatHeader,
  renderChatList,
  renderGate,
  renderMessages,
  renderMessagesLoading,
  renderSearchResults,
  showNotice,
} from "./inbox-render.js?v=8";
import { isAttachmentSizeAllowed } from "./inbox-attach.js?v=1";
import {
  renderMailAccounts,
  renderMailBody,
  renderMailHeader,
  renderMailList,
  renderMailLoading,
} from "./inbox-mail-render.js?v=5";

const {
  createMailBodyUrl,
  createMediaUrl,
  fetchAccounts,
  fetchChats,
  fetchMailAccounts,
  fetchMailAttachments,
  fetchMailMessages,
  fetchMailThread,
  fetchMessages,
  fetchOlderMessages,
  hasLivePresence,
  hasOlderMessages,
  markChatRead,
  queueMailReply,
  queueMediaRequest,
  queueOutbox,
  removeOutboxFile,
  searchMail,
  searchMessages,
  subscribeToBridge,
  subscribeToMail,
  unsubscribe,
  uploadOutboxFile,
} = await loadBackend();

const MODE_CHATS = "chats";
const MODE_MAIL = "mail";

const SEARCH_DELAY_MS = 300;
// Re-draws relative times ("virun 5 Min.") and stale marks; makes no request.
const ACCOUNT_REFRESH_MS = 30 * 1000;
const PENDING_MATCH_WINDOW_MS = 2 * 60 * 1000;
const REALTIME_NOTICE_MS = 2500;
const REALTIME_ERROR_STATES = Object.freeze(["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"]);

let state = Object.freeze({
  accounts: [],
  attachment: null,
  chats: [],
  filter: "all",
  mailAccounts: [],
  mailAttachments: [],
  mailFilter: "all",
  mailMessages: [],
  mailSearchResults: [],
  mailThread: [],
  messages: [],
  mode: MODE_CHATS,
  pending: [],
  searchResults: [],
  searchTerm: "",
  selectedChatId: null,
  selectedMailId: null,
});
let bridgeChannel = null;
let mailChannel = null;
let searchTimer = null;
let accountTimer = null;
let noticeTimer = null;
let isUploading = false;

function setState(patch) {
  state = Object.freeze({ ...state, ...patch });
}

function currentChat() {
  return state.chats.find((chat) => chat.id === state.selectedChatId) || null;
}

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("lb-LU", { maximumFractionDigits: 1 })} MB`;
}

function syncComposerAttachmentUi() {
  const canAttach = state.mode === MODE_CHATS && ["whatsapp", "imessage"].includes(currentChat()?.service);
  document.getElementById("attachButton").hidden = !canAttach;
  document.getElementById("messageInput").placeholder = state.mode === MODE_MAIL
    ? "Äntwert…"
    : state.attachment ? "Beschreiwung (optional)…" : "Noriicht…";
}

function renderAttachmentPreview() {
  const host = document.getElementById("attachmentPreview");
  host.replaceChildren();
  host.hidden = !state.attachment;
  if (!state.attachment) {
    syncComposerAttachmentUi();
    return;
  }

  const { file, objectUrl } = state.attachment;
  if (objectUrl) {
    const image = document.createElement("img");
    image.className = "attachment-thumb";
    image.src = objectUrl;
    image.alt = "Bildvirschau";
    host.append(image);
  } else {
    const icon = document.createElement("span");
    icon.className = "attachment-icon";
    icon.textContent = "📎";
    host.append(icon);
  }

  const details = document.createElement("span");
  details.className = "attachment-details";
  const name = document.createElement("span");
  name.className = "attachment-name";
  name.textContent = file.name || "file";
  const size = document.createElement("span");
  size.className = "attachment-size";
  size.textContent = formatFileSize(file.size);
  details.append(name, size);

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "attachment-remove";
  remove.textContent = "Ewechhuelen";
  remove.disabled = isUploading;
  remove.onclick = clearAttachment;
  host.append(details, remove);
  syncComposerAttachmentUi();
}

function clearAttachment() {
  if (state.attachment?.objectUrl) URL.revokeObjectURL(state.attachment.objectUrl);
  setState({ attachment: null });
  document.getElementById("attachmentInput").value = "";
  renderAttachmentPreview();
}

function onAttachmentChange(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!isAttachmentSizeAllowed(file.size)) {
    event.target.value = "";
    showNotice("Ze grouss (max. 64 MB)", "error");
    return;
  }
  if (state.attachment?.objectUrl) URL.revokeObjectURL(state.attachment.objectUrl);
  const objectUrl = file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
  setState({ attachment: Object.freeze({ file, objectUrl }) });
  renderAttachmentPreview();
}

function setUploading(uploading) {
  isUploading = uploading;
  const send = document.getElementById("sendButton");
  send.disabled = uploading;
  send.textContent = uploading ? "Gëtt eropgelueden…" : "Schécken";
  document.getElementById("attachButton").disabled = uploading;
  const remove = document.querySelector(".attachment-remove");
  if (remove) remove.disabled = uploading;
  document.getElementById("composer").setAttribute("aria-busy", String(uploading));
}

function chatsById() {
  return Object.fromEntries(state.chats.map((chat) => [chat.id, chat]));
}

function filteredChats() {
  if (state.filter === "all") return state.chats;
  return state.chats.filter((chat) => chat.service === state.filter);
}

function mailAccountsById() {
  return Object.fromEntries(state.mailAccounts.map((account) => [account.id, account]));
}

function currentMail() {
  return state.mailMessages.find((mail) => mail.id === state.selectedMailId)
    || state.mailSearchResults.find((mail) => mail.id === state.selectedMailId)
    || null;
}

function filteredMail() {
  const source = state.searchTerm ? state.mailSearchResults : state.mailMessages;
  if (state.mailFilter === "people") return source.filter((mail) => !mail.is_bulk);
  if (state.mailFilter === "bulk") return source.filter((mail) => mail.is_bulk);
  if (state.mailFilter === "unread") {
    return source.filter((mail) => !mail.is_read && !mail.is_from_me);
  }
  return source;
}

function drawAccounts() {
  renderAccounts(state.accounts, Date.now(), { ignoreStale: hasLivePresence });
}

function renderSidebar() {
  if (state.mode === MODE_MAIL) {
    renderMailList(filteredMail(), state.selectedMailId, selectMail, mailAccountsById());
    return;
  }
  if (state.searchTerm) {
    renderSearchResults(state.searchResults, chatsById(), selectChat);
    return;
  }
  renderChatList(filteredChats(), state.selectedChatId, selectChat, (path) => createMediaUrl(supabase, path));
}

function showError(error) {
  const message = error instanceof Error ? error.message : "En onbekannte Feeler ass geschitt.";
  showNotice(message, "error");
}

function pendingForCurrentChat() {
  return state.pending.filter((item) => item.chatId === state.selectedChatId);
}

function renderMailConversation() {
  const mail = currentMail();
  renderMailHeader(mail, mailAccountsById()[mail?.account_id], closeMobileChat);
  renderMailBody(mail, state.mailThread, {
    attachments: state.mailAttachments,
    createBodyUrl: (path) => createMailBodyUrl(supabase, path),
    onError: showError,
  });
}

function renderConversation(options = {}) {
  if (state.mode === MODE_MAIL) {
    renderMailConversation();
    return;
  }
  renderChatHeader(currentChat(), closeMobileChat);
  renderMessages(state.messages, pendingForCurrentChat(), {
    createMediaUrl: (path) => createMediaUrl(supabase, path),
    keepScroll: Boolean(options.keepScroll),
    onError: showError,
    onLoadOlder: hasOlderMessages(state.selectedChatId) ? loadOlderMessages : null,
    onMediaRequest: requestMedia,
    onRetry: retryPending,
  });
}

function setFilter(service) {
  setState({ filter: service });
  document.querySelectorAll("[data-service-filter]").forEach((button) => {
    button.classList.toggle("active", button.dataset.serviceFilter === service);
    button.setAttribute("aria-pressed", String(button.dataset.serviceFilter === service));
  });
  renderSidebar();
}

function setMailFilter(kind) {
  setState({ mailFilter: kind });
  document.querySelectorAll("[data-mail-filter]").forEach((button) => {
    button.classList.toggle("active", button.dataset.mailFilter === kind);
    button.setAttribute("aria-pressed", String(button.dataset.mailFilter === kind));
  });
  renderSidebar();
}

function setMode(mode) {
  if (state.mode === mode) return;
  clearAttachment();
  setState({ mode, searchTerm: "", searchResults: [], mailSearchResults: [] });
  const isMail = mode === MODE_MAIL;
  document.querySelectorAll("[data-mode]").forEach((button) => {
    button.classList.toggle("active", button.dataset.mode === mode);
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  });
  document.getElementById("chatFilters").hidden = isMail;
  document.getElementById("mailFilters").hidden = !isMail;
  document.getElementById("mailStrip").hidden = !isMail;
  document.getElementById("connectionStrip").hidden = isMail;
  document.getElementById("sidebarTitle").textContent = isMail ? "All Mailen" : "All Chats";
  const search = document.getElementById("searchInput");
  search.value = "";
  search.placeholder = isMail ? "Mailen duerchsichen…" : "Noriichten duerchsichen…";
  document.getElementById("composer").hidden = isMail
    ? !state.selectedMailId
    : !state.selectedChatId;
  syncComposerAttachmentUi();
  closeMobileChat();
  renderSidebar();
  renderConversation();
}

function closeMobileChat() {
  document.getElementById("app").classList.remove("chat-open");
}

async function loadMailDetail(mail) {
  const [mailThread, mailAttachments] = await Promise.all([
    fetchMailThread(supabase, mail.thread_key, mail.id),
    mail.has_attachments ? fetchMailAttachments(supabase, mail.id) : Promise.resolve([]),
  ]);
  return { mailAttachments, mailThread };
}

async function selectMail(mailId) {
  const mail = state.mailMessages.find((entry) => entry.id === mailId)
    || state.mailSearchResults.find((entry) => entry.id === mailId);
  if (!mail) {
    showNotice("Dës Mail ass net méi verfügbar.", "error");
    return;
  }
  clearAttachment();
  setState({ mailAttachments: [], mailThread: [], selectedMailId: mailId });
  renderSidebar();
  renderMailHeader(mail, mailAccountsById()[mail.account_id], closeMobileChat);
  renderMailLoading();
  document.getElementById("app").classList.add("chat-open");
  document.getElementById("composer").hidden = false;
  try {
    const detail = await loadMailDetail(mail);
    if (state.selectedMailId !== mailId) return;
    setState(detail);
    renderMailConversation();
  } catch (error) {
    if (state.selectedMailId !== mailId) return;
    renderMailConversation();
    showError(error);
  }
}

async function sendMailReply(body) {
  const mail = currentMail();
  if (!mail) return;
  try {
    await queueMailReply(supabase, mail, body);
    showNotice("Äntwert an d'Waardschlaang gesat.", "success");
  } catch (error) {
    showError(error);
  }
}

async function selectChat(chatId, remoteId = null) {
  const chat = state.chats.find((entry) => entry.id === chatId);
  if (!chat) {
    showNotice("Dëse Chat ass net méi verfügbar.", "error");
    return;
  }
  clearAttachment();
  setState({ messages: [], selectedChatId: chatId });
  syncComposerAttachmentUi();
  renderSidebar();
  renderChatHeader(chat, closeMobileChat);
  renderMessagesLoading();
  document.getElementById("app").classList.add("chat-open");
  document.getElementById("composer").hidden = false;
  try {
    const messages = await fetchMessages(supabase, chatId);
    if (state.selectedChatId !== chatId) return;
    setState({ messages });
    renderConversation();
    highlightMessage(remoteId);
    if (chat.unread) void markOpenedChatRead(chat);
  } catch (error) {
    if (state.selectedChatId !== chatId) return;
    setState({ messages: [] });
    renderConversation();
    showError(error);
  }
}

async function markOpenedChatRead(chat) {
  try {
    const updated = await markChatRead(supabase, chat);
    if (updated) onChatUpdate(updated);
  } catch (error) {
    console.warn("Chat could not be marked as read:", error);
  }
}

async function loadOlderMessages() {
  const chatId = state.selectedChatId;
  try {
    const older = await fetchOlderMessages(supabase, chatId);
    if (state.selectedChatId !== chatId) return;
    setState({ messages: sortedMessages(older.reduce(upsertById, state.messages)) });
    renderConversation({ keepScroll: true });
  } catch (error) {
    showError(error);
  }
}

function createPending(chat, body, mediaPath = null, file = null) {
  return Object.freeze({
    body,
    chatId: chat.id,
    createdAt: new Date().toISOString(),
    error: null,
    fileName: file?.name || null,
    isImage: Boolean(file?.type?.startsWith("image/")),
    localId: crypto.randomUUID(),
    mediaPath,
    outboxId: null,
    sentRemoteId: null,
    status: "queued",
  });
}

function replacePending(localId, patch) {
  const pending = state.pending.map((item) => item.localId === localId
    ? Object.freeze({ ...item, ...patch })
    : item);
  setState({ pending });
  renderConversation();
}

// A fast bridge can push the outbox status over the socket before the POST
// that queued it has answered; keep such early updates until that answer.
const earlyOutboxUpdates = new Map();
const EARLY_OUTBOX_MAX = 50;
const OUTBOX_STATUS_RANK = Object.freeze({ queued: 0, sending: 1, sent: 2, failed: 2 });

function pendingPatchFromOutbox(outbox) {
  const early = earlyOutboxUpdates.get(outbox.id);
  earlyOutboxUpdates.delete(outbox.id);
  const isEarlyNewer = early
    && (OUTBOX_STATUS_RANK[early.status] ?? 0) >= (OUTBOX_STATUS_RANK[outbox.status] ?? 0);
  const latest = isEarlyNewer ? early : outbox;
  return {
    error: latest.error,
    outboxId: outbox.id,
    sentRemoteId: latest.sent_remote_id,
    status: latest.status,
  };
}

async function enqueuePending(pending, chat) {
  try {
    const outbox = await queueOutbox(supabase, chat, pending.body, pending.mediaPath);
    replacePending(pending.localId, pendingPatchFromOutbox(outbox));
  } catch (error) {
    const message = error instanceof Error ? error.message : "D'Noriicht konnt net geschéckt ginn.";
    replacePending(pending.localId, { error: message, status: "failed" });
    showError(error);
  }
}

function removePending(localId) {
  setState({ pending: state.pending.filter((item) => item.localId !== localId) });
  renderConversation();
}

async function sendAttachment(chat, body, attachment) {
  if (!["whatsapp", "imessage"].includes(chat.service)) return;
  if (!isAttachmentSizeAllowed(attachment.file.size)) {
    showNotice("Ze grouss (max. 64 MB)", "error");
    return;
  }

  const input = document.getElementById("messageInput");
  let mediaPath = null;
  let pending = null;
  setUploading(true);
  try {
    mediaPath = await uploadOutboxFile(supabase, attachment.file);
    pending = createPending(chat, body || null, mediaPath, attachment.file);
    setState({ pending: [...state.pending, pending] });
    renderConversation();
    let outbox;
    try {
      outbox = await queueOutbox(supabase, chat, pending.body, mediaPath);
    } catch (error) {
      removePending(pending.localId);
      await removeOutboxFile(supabase, mediaPath);
      showError(error);
      return;
    }
    replacePending(pending.localId, pendingPatchFromOutbox(outbox));
    if (state.attachment === attachment) {
      input.value = "";
      clearAttachment();
    }
  } catch (error) {
    showError(error);
  } finally {
    setUploading(false);
  }
}

async function sendMessage(event) {
  event.preventDefault();
  if (isUploading) return;
  const input = document.getElementById("messageInput");
  const body = input.value.trim();
  if (state.mode === MODE_MAIL) {
    if (!body) return;
    input.value = "";
    void sendMailReply(body);
    return;
  }
  const chat = currentChat();
  if (!chat || (!body && !state.attachment)) return;
  if (state.attachment) {
    void sendAttachment(chat, body, state.attachment);
    return;
  }
  input.value = "";
  const pending = createPending(chat, body);
  setState({ pending: [...state.pending, pending] });
  renderConversation();
  void enqueuePending(pending, chat);
}

function retryPending(localId) {
  const pending = state.pending.find((item) => item.localId === localId);
  const chat = state.chats.find((item) => item.id === pending?.chatId);
  if (!pending || !chat) {
    showNotice("D'Noriicht kann net nach eng Kéier geschéckt ginn.", "error");
    return;
  }
  replacePending(localId, { error: null, outboxId: null, sentRemoteId: null, status: "queued" });
  void enqueuePending(Object.freeze({ ...pending, error: null, status: "queued" }), chat);
}

async function requestMedia(messageId) {
  const message = state.messages.find((entry) => entry.id === messageId);
  if (!message || message.media_state !== "none") return;
  const messages = state.messages.map((entry) => entry.id === messageId
    ? Object.freeze({ ...entry, media_state: "requested" })
    : entry);
  setState({ messages });
  renderConversation();
  try {
    await queueMediaRequest(supabase, messageId);
  } catch (error) {
    const reverted = state.messages.map((entry) => entry.id === messageId
      ? Object.freeze({ ...entry, media_state: "none" })
      : entry);
    setState({ messages: reverted });
    renderConversation();
    showError(error);
  }
}

function sortedChats(chats) {
  return [...chats].sort((left, right) => {
    const rightTime = new Date(right.last_at || 0).getTime();
    const leftTime = new Date(left.last_at || 0).getTime();
    return rightTime - leftTime;
  });
}

function sortedMail(mail) {
  return [...mail].sort((left, right) => {
    const rightTime = new Date(right.sent_at || 0).getTime();
    const leftTime = new Date(left.sent_at || 0).getTime();
    return rightTime - leftTime;
  });
}

function sortedMessages(messages) {
  return [...messages].sort((left, right) => {
    const leftTime = new Date(left.sent_at || 0).getTime();
    const rightTime = new Date(right.sent_at || 0).getTime();
    return leftTime - rightTime;
  });
}

function upsertById(items, incoming) {
  const hasItem = items.some((item) => item.id === incoming.id);
  if (!hasItem) return [...items, incoming];
  return items.map((item) => item.id === incoming.id ? Object.freeze({ ...item, ...incoming }) : item);
}

function onChatUpdate(chat) {
  setState({ chats: sortedChats(upsertById(state.chats, chat)) });
  renderSidebar();
  if (chat.id === state.selectedChatId) {
    renderChatHeader(currentChat(), closeMobileChat);
    syncComposerAttachmentUi();
  }
}

function matchesPending(message, pending) {
  if (pending.chatId !== message.chat_id) return false;
  if ((pending.body || null) !== (message.body || null)) return false;
  if (pending.mediaPath && pending.mediaPath !== message.media_path) return false;
  if (pending.sentRemoteId && pending.sentRemoteId === message.remote_id) return true;
  const sentAt = new Date(message.sent_at).getTime();
  const queuedAt = new Date(pending.createdAt).getTime();
  return Math.abs(sentAt - queuedAt) <= PENDING_MATCH_WINDOW_MS;
}

function onMessageInsert(message) {
  const matched = message.is_from_me
    ? state.pending.find((pending) => matchesPending(message, pending))
    : null;
  const pending = matched
    ? state.pending.filter((item) => item.localId !== matched.localId)
    : state.pending;
  const messages = message.chat_id === state.selectedChatId
    ? sortedMessages(upsertById(state.messages, message))
    : state.messages;
  setState({ messages, pending });
  if (message.chat_id === state.selectedChatId) renderConversation();
}

function onMessageUpdate(message) {
  if (message.chat_id !== state.selectedChatId) return;
  setState({ messages: sortedMessages(upsertById(state.messages, message)) });
  renderConversation();
}

function onOutboxUpdate(outbox) {
  const isKnown = state.pending.some((item) => item.outboxId === outbox.id);
  const isAwaitingAnswer = state.pending.some((item) => item.outboxId === null && item.status === "queued");
  if (!isKnown && isAwaitingAnswer) {
    if (earlyOutboxUpdates.size >= EARLY_OUTBOX_MAX) earlyOutboxUpdates.clear();
    earlyOutboxUpdates.set(outbox.id, outbox);
  }
  const pending = state.pending.map((item) => item.outboxId === outbox.id
    ? Object.freeze({
      ...item,
      error: outbox.error,
      sentRemoteId: outbox.sent_remote_id,
      status: outbox.status,
    })
    : item);
  setState({ pending });
  if (outbox.chat_id === state.selectedChatId) renderConversation();
}

function onAccountUpdate(account) {
  setState({ accounts: upsertById(state.accounts, account) });
  drawAccounts();
}

function onMailInsert(mail) {
  setState({
    mailMessages: sortedMail(upsertById(state.mailMessages, mail)),
  });
  if (state.mode === MODE_MAIL) renderSidebar();
}

function onMailUpdate(mail) {
  setState({
    mailMessages: sortedMail(upsertById(state.mailMessages, mail)),
    mailThread: state.mailThread.some((entry) => entry.id === mail.id)
      ? upsertById(state.mailThread, mail)
      : state.mailThread,
  });
  if (state.mode !== MODE_MAIL) return;
  renderSidebar();
  if (state.selectedMailId === mail.id) renderMailConversation();
}

function onMailOutboxUpdate(outbox) {
  if (outbox.status === "sent") showNotice("Mail geschéckt.", "success");
  if (outbox.status === "failed") {
    showNotice(outbox.error || "D'Mail konnt net geschéckt ginn.", "error");
  }
}

function onMailAccountUpdate(account) {
  setState({ mailAccounts: upsertById(state.mailAccounts, account) });
  renderMailAccounts(state.mailAccounts);
}

function onRealtimeStatus(status) {
  if (status === "SUBSCRIBED") {
    showNotice("Live-Verbindung aktiv.", "success");
    window.clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => showNotice(""), REALTIME_NOTICE_MS);
    return;
  }
  if (REALTIME_ERROR_STATES.includes(status)) {
    showNotice("D'Live-Verbindung ass ënnerbrach. D'Donnéeë kënnen al sinn.", "error");
  }
}

async function runMailSearch(term) {
  try {
    const mailSearchResults = await searchMail(supabase, term);
    if (state.searchTerm !== term) return;
    setState({ mailSearchResults });
    renderSidebar();
  } catch (error) {
    if (state.searchTerm !== term) return;
    setState({ mailSearchResults: [] });
    renderSidebar();
    showError(error);
  }
}

async function runSearch(term) {
  try {
    const searchResults = await searchMessages(supabase, term);
    if (state.searchTerm !== term) return;
    setState({ searchResults });
    renderSidebar();
  } catch (error) {
    if (state.searchTerm !== term) return;
    setState({ searchResults: [] });
    renderSidebar();
    showError(error);
  }
}

function onSearchInput(event) {
  const searchTerm = event.target.value.trim();
  window.clearTimeout(searchTimer);
  setState({ mailSearchResults: [], searchResults: [], searchTerm });
  renderSidebar();
  if (!searchTerm) return;
  const run = state.mode === MODE_MAIL ? runMailSearch : runSearch;
  searchTimer = window.setTimeout(() => void run(searchTerm), SEARCH_DELAY_MS);
}

function stopAuthenticatedApp() {
  if (bridgeChannel) void unsubscribe(supabase, bridgeChannel);
  bridgeChannel = null;
  if (mailChannel) void unsubscribe(supabase, mailChannel);
  mailChannel = null;
  window.clearInterval(accountTimer);
  accountTimer = null;
  window.clearTimeout(searchTimer);
  clearAttachment();
  setUploading(false);
  setState({
    accounts: [],
    attachment: null,
    chats: [],
    filter: "all",
    mailAccounts: [],
    mailAttachments: [],
    mailMessages: [],
    mailSearchResults: [],
    mailThread: [],
    messages: [],
    pending: [],
    searchResults: [],
    searchTerm: "",
    selectedChatId: null,
    selectedMailId: null,
  });
  document.getElementById("app").classList.remove("chat-open");
  document.getElementById("composer").hidden = true;
  document.getElementById("searchInput").value = "";
  syncComposerAttachmentUi();
  renderGate(true, openAuthModal);
}

async function loadLists() {
  const [chats, accounts, mailAccounts, mailMessages] = await Promise.all([
    fetchChats(supabase),
    fetchAccounts(supabase),
    fetchMailAccounts(supabase).catch(() => []),
    fetchMailMessages(supabase).catch(() => []),
  ]);
  setState({
    accounts,
    chats: sortedChats(chats),
    mailAccounts,
    mailMessages: sortedMail(mailMessages),
  });
  drawAccounts();
  renderMailAccounts(state.mailAccounts);
  renderSidebar();
}

async function refreshOpenChat() {
  const chatId = state.selectedChatId;
  if (!chatId) return;
  const messages = await fetchMessages(supabase, chatId);
  if (state.selectedChatId !== chatId) return;
  // A reply the live connection missed would otherwise show twice.
  const pending = state.pending.filter((item) => !messages.some(
    (message) => message.is_from_me && matchesPending(message, item),
  ));
  setState({ messages, pending });
}

async function refreshOpenMail() {
  const mail = currentMail();
  if (!mail) return;
  const detail = await loadMailDetail(mail);
  if (state.selectedMailId === mail.id) setState(detail);
}

// Live events are not replayed after a gap (reconnect, resync): reload what is on screen.
async function reloadAfterGap() {
  try {
    await loadLists();
    await (state.mode === MODE_MAIL ? refreshOpenMail() : refreshOpenChat());
    renderConversation();
  } catch (error) {
    showError(error);
  }
}

async function refreshAccounts() {
  try {
    setState({ accounts: await fetchAccounts(supabase) });
    drawAccounts();
  } catch (error) {
    console.warn("Accounts could not be refreshed:", error);
  }
}

async function startAuthenticatedApp() {
  const activeSession = session();
  if (!activeSession) {
    stopAuthenticatedApp();
    return;
  }
  renderGate(false, openAuthModal);
  void renderPushToggle();
  if (!accountTimer) {
    accountTimer = window.setInterval(() => {
      drawAccounts();
      renderSidebar();
    }, ACCOUNT_REFRESH_MS);
  }
  try {
    await loadLists();
    renderChatHeader(null, closeMobileChat);
    subscribe(activeSession.user.id);
    openChatFromUrl();
  } catch (error) {
    showError(error);
  }
}

function subscribe(userId) {
  if (bridgeChannel) void unsubscribe(supabase, bridgeChannel);
  bridgeChannel = subscribeToBridge(supabase, userId, {
    onAccountUpdate,
    onChatUpdate,
    onMessageInsert,
    onMessageUpdate,
    onOutboxUpdate,
    onPresence: refreshAccounts,
    onReconnect: reloadAfterGap,
    onResync: reloadAfterGap,
    onStatus: onRealtimeStatus,
  });
  if (mailChannel) void unsubscribe(supabase, mailChannel);
  mailChannel = subscribeToMail(supabase, userId, {
    onMailAccountUpdate,
    onMailInsert,
    onMailOutboxUpdate,
    onMailUpdate,
    onStatus: () => {},
  });
}

function openChatFromUrl() {
  const chatId = Number(new URLSearchParams(location.search).get("chat"));
  if (!Number.isInteger(chatId) || chatId <= 0) return;
  void selectChat(chatId);
}

function bindUi() {
  document.getElementById("composer").addEventListener("submit", sendMessage);
  document.getElementById("attachButton").addEventListener("click", () => {
    document.getElementById("attachmentInput").click();
  });
  document.getElementById("attachmentInput").addEventListener("change", onAttachmentChange);
  document.getElementById("searchInput").addEventListener("input", onSearchInput);
  document.querySelectorAll("[data-service-filter]").forEach((button) => {
    button.addEventListener("click", () => setFilter(button.dataset.serviceFilter));
  });
  document.querySelectorAll("[data-mail-filter]").forEach((button) => {
    button.addEventListener("click", () => setMailFilter(button.dataset.mailFilter));
  });
  document.querySelectorAll("[data-mode]").forEach((button) => {
    button.addEventListener("click", () => setMode(button.dataset.mode));
  });
}

// The chats-only home-screen app ("Noriichten", see inbox.html): own titles.
function applyAppMode() {
  if (document.documentElement.dataset.app !== "noriichten") return;
  document.getElementById("brandTitle").textContent = "Noriichten";
  document.getElementById("gateTitle").textContent = "Noriichten";
  document.getElementById("gateText").textContent =
    "Mell dech un, fir deng WhatsApp- an iMessage-Noriichten ze gesinn.";
}
applyAppMode();

// ---- Web Push for new chat messages (the bell in the header) -------------------
const PUSH_LABELS = Object.freeze({ on: "🔔 Notifikatiounen un", off: "🔕 Notifikatiounen aus" });
const isHomeScreenApp = () => window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
const isAppleTouch = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

async function renderPushToggle() {
  const button = document.getElementById("pushToggle");
  const state = await pushState().catch(() => "unsupported");
  // Safari on iPad/iPhone only does push inside a home-screen app: keep the
  // button there so it can say how, hide it on browsers that can never push.
  button.hidden = state === "unsupported" && !(isAppleTouch() && !isHomeScreenApp());
  const isOn = state === "subscribed";
  button.textContent = isOn ? PUSH_LABELS.on : PUSH_LABELS.off;
  button.setAttribute("aria-pressed", String(isOn));
  button.dataset.state = state;
}

async function togglePush() {
  const button = document.getElementById("pushToggle");
  const state = button.dataset.state;
  if (state === "unsupported") {
    showNotice("Notifikatiounen ginn um iPad nëmmen an der App: an Safari Deelen → „Zum Home-Bildschirm“, dann Noriichten vum Home-Bildschierm opmaachen.", "info");
    return;
  }
  if (state === "denied") {
    showNotice("Notifikatiounen sinn blockéiert: Astellungen → Notifikatiounen → Noriichten → erlaben.", "error");
    return;
  }
  button.disabled = true;
  try {
    if (state === "subscribed") {
      await disablePush();
      showNotice("Notifikatiounen op dësem Apparat aus.", "info");
    } else {
      const result = await enablePush();
      if (result.ok) showNotice("Notifikatiounen un: nei WhatsApp- an iMessage-Noriichten kommen op dësen Apparat.", "success");
      else showNotice(result.error || "Notifikatiounen konnten net ugeschalt ginn.", "error");
    }
  } catch (error) {
    console.error("push toggle failed", error);
    showNotice("Notifikatiounen konnten net geännert ginn.", "error");
  } finally {
    button.disabled = false;
    await renderPushToggle();
  }
}

document.getElementById("pushToggle").addEventListener("click", () => void togglePush());

let clientError = null;
const supabase = await client().catch((error) => {
  clientError = error;
  return null;
});
if (supabase) {
  bindUi();
  onAuth((activeSession) => {
    if (!activeSession) document.getElementById("pushToggle").hidden = true;
    if (activeSession) void startAuthenticatedApp();
    else stopAuthenticatedApp();
  });
  await startAuthenticatedApp();
} else {
  renderGate(true, openAuthModal);
  showError(new Error(`D'Verbindung mam Login ass feelgeschloen. ${clientError?.message || ""}`.trim()));
}
