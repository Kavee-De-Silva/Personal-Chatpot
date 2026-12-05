// Default configuration derived from the user's starter Gemini integration
const DEFAULT_API_KEY = " ";
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_SYSTEM_INSTRUCTION =
    "You are a helpful, accurate, and friendly Personal Chatbot. Format responses clearly using Markdown when helpful.";
const DEFAULT_TEMPERATURE = 0.7;

const STORAGE_KEYS = {
    CHATS: "personal_chatbot_chats_v1",
    ACTIVE_CHAT_ID: "personal_chatbot_active_id_v1",
    SETTINGS: "personal_chatbot_settings_v1",
    THEME: "personal_chatbot_theme_v1"
};

// Application state
let chats = [];
let activeChatId = null;
let settings = loadSettings();
let pendingAttachment = null; // { name, mimeType, base64, dataUrl }
let isGenerating = false;
let activeAbortController = null;

// DOM Elements
const appShell = document.querySelector(".app-shell");
const sidebar = document.getElementById("sidebar");
const sidebarBackdrop = document.getElementById("sidebarBackdrop");
const toggleSidebarBtn = document.getElementById("toggleSidebarBtn");
const closeSidebarBtn = document.getElementById("closeSidebarBtn");
const newChatBtn = document.getElementById("newChatBtn");
const chatListEl = document.getElementById("chatList");
const themeToggleBtn = document.getElementById("themeToggleBtn");
const themeToggleLabel = document.getElementById("themeToggleLabel");
const themeIconSun = document.getElementById("themeIconSun");
const themeIconMoon = document.getElementById("themeIconMoon");
const hljsThemeLink = document.getElementById("hljsTheme");

const modelSelect = document.getElementById("modelSelect");
const exportChatBtn = document.getElementById("exportChatBtn");
const clearChatBtn = document.getElementById("clearChatBtn");

const chatContainer = document.getElementById("chatContainer");
const welcomeScreen = document.getElementById("welcomeScreen");
const resultEl = document.getElementById("result");

const chatForm = document.getElementById("chatForm");
const composerBox = document.querySelector(".composer-box");
const promptInput = document.getElementById("promptInput");
const sendBtn = document.getElementById("sendBtn");
const stopBtn = document.getElementById("stopBtn");
const attachBtn = document.getElementById("attachBtn");
const imageInput = document.getElementById("imageInput");
const attachmentPreview = document.getElementById("attachmentPreview");
const attachmentThumb = document.getElementById("attachmentThumb");
const attachmentName = document.getElementById("attachmentName");
const removeAttachmentBtn = document.getElementById("removeAttachmentBtn");

const settingsBtn = document.getElementById("settingsBtn");
const settingsModal = document.getElementById("settingsModal");
const closeSettingsBtn = document.getElementById("closeSettingsBtn");
const settingsForm = document.getElementById("settingsForm");
const apiKeyInput = document.getElementById("apiKeyInput");
const toggleApiKeyVisBtn = document.getElementById("toggleApiKeyVisBtn");
const systemInstructionInput = document.getElementById("systemInstructionInput");
const temperatureInput = document.getElementById("temperatureInput");
const temperatureValue = document.getElementById("temperatureValue");
const resetSettingsBtn = document.getElementById("resetSettingsBtn");
const toastEl = document.getElementById("toast");

// Configure marked for clean GitHub-flavored Markdown
if (typeof marked !== "undefined") {
    marked.setOptions({
        breaks: true,
        gfm: true
    });
}

// Initialize app
init();

function init() {
    applyTheme(localStorage.getItem(STORAGE_KEYS.THEME) || "dark");
    modelSelect.value = settings.model || DEFAULT_MODEL;
     chats = loadChats();
    const savedActiveId = localStorage.getItem(STORAGE_KEYS.ACTIVE_CHAT_ID);
    if (savedActiveId && chats.some((c) => c.id === savedActiveId)) {
        activeChatId = savedActiveId;
    } else if (chats.length > 0) {
        activeChatId = chats[0].id;
    } else {
        createNewChat(false);
    }
    bindEvents();
    renderChatList();
    renderMessages();
    updateSendButtonState();
}
function bindEvents() {
    // Sidebar controls
    toggleSidebarBtn.addEventListener("click", () => {
        if (window.innerWidth <= 768) {
            appShell.classList.toggle("sidebar-open-mobile");
        } else {
            appShell.classList.toggle("sidebar-collapsed");
        }
    });

        closeSidebarBtn.addEventListener("click", closeMobileSidebar);
    sidebarBackdrop.addEventListener("click", closeMobileSidebar);
    newChatBtn.addEventListener("click", () => {
        if (isGenerating) stopGeneration();
        createNewChat(true);
        closeMobileSidebar();
    });
    // Theme toggle
    themeToggleBtn.addEventListener("click", () => {
        const current = document.documentElement.getAttribute("data-theme") || "dark";
        const next = current === "dark" ? "light" : "dark";
        applyTheme(next);
        localStorage.setItem(STORAGE_KEYS.THEME, next);
    });
    // Model selector
    modelSelect.addEventListener("change", () => {
        settings.model = modelSelect.value;
        saveSettings();
        showToast(`Model switched to ${settings.model}`);
    });

     // Clear & Export chat
    clearChatBtn.addEventListener("click", () => {
        const chat = getActiveChat();
        if (!chat || chat.messages.length === 0) return;
        if (isGenerating) stopGeneration();
        chat.messages = [];
        chat.title = "New Chat";
        chat.updatedAt = Date.now();
        saveChats();
        renderChatList();
        renderMessages();
        showToast("Chat cleared");
    });
    exportChatBtn.addEventListener("click", exportActiveChat);

    // Starter prompt cards
    document.querySelectorAll(".starter-card").forEach((card) => {
        card.addEventListener("click", () => {
            const prompt = card.dataset.prompt;
            if (!prompt) return;
            promptInput.value = prompt;
            autoResizeTextarea();
            updateSendButtonState();
            handleSendMessage();
        });
    });
    // Composer input
    promptInput.addEventListener("input", () => {
        autoResizeTextarea();
        updateSendButtonState();
    });
    promptInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (!isGenerating && canSend()) {
                handleSendMessage();
            }
        }
    });

    chatForm.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!isGenerating && canSend()) {
            handleSendMessage();
        }
    });
    stopBtn.addEventListener("click", stopGeneration);
    // Image attachment (picker, paste, drag & drop)
    attachBtn.addEventListener("click", () => imageInput.click());
    imageInput.addEventListener("change", (e) => {
        const file = e.target.files?.[0];
        if (file) handleImageFile(file);
        imageInput.value = "";
    });

     removeAttachmentBtn.addEventListener("click", clearAttachment);
    promptInput.addEventListener("paste", (e) => {
        const items = e.clipboardData?.items;
        if (!items) return;
        for (const item of items) {
            if (item.type.startsWith("image/")) {
                const file = item.getAsFile();
                if (file) {
                    e.preventDefault();
                    handleImageFile(file);
                }
                break;
            }
        }
    });

     composerBox.addEventListener("dragover", (e) => {
        e.preventDefault();
        composerBox.classList.add("drag-over");
    });
    composerBox.addEventListener("dragleave", () => {
        composerBox.classList.remove("drag-over");
    });
    composerBox.addEventListener("drop", (e) => {
        e.preventDefault();
        composerBox.classList.remove("drag-over");
        const file = e.dataTransfer?.files?.[0];
        if (file && file.type.startsWith("image/")) {
            handleImageFile(file);
        }
    });

    // Settings modal
    settingsBtn.addEventListener("click", openSettingsModal);
    closeSettingsBtn.addEventListener("click", closeSettingsModal);
    settingsModal.addEventListener("click", (e) => {
        if (e.target === settingsModal) closeSettingsModal();
    });
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !settingsModal.hidden) {
            closeSettingsModal();
        }
    });

    toggleApiKeyVisBtn.addEventListener("click", () => {
        const isPassword = apiKeyInput.type === "password";
        apiKeyInput.type = isPassword ? "text" : "password";
        toggleApiKeyVisBtn.textContent = isPassword ? "Hide" : "Show";
    });
    temperatureInput.addEventListener("input", () => {
        temperatureValue.textContent = temperatureInput.value;
    });

    settingsForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const key = apiKeyInput.value.trim();
        if (!key) {
            showToast("API key cannot be empty");
            return;
        }
        settings.apiKey = key;
        settings.systemInstruction = systemInstructionInput.value.trim();
        settings.temperature = parseFloat(temperatureInput.value);
        saveSettings();
        closeSettingsModal();
        showToast("Settings saved");
    });

    resetSettingsBtn.addEventListener("click", () => {
        settings = {
            apiKey: DEFAULT_API_KEY,
            model: DEFAULT_MODEL,
            systemInstruction: DEFAULT_SYSTEM_INSTRUCTION,
            temperature: DEFAULT_TEMPERATURE
        };
        saveSettings();
        modelSelect.value = settings.model;
        populateSettingsForm();
        showToast("Settings reset to defaults");
    });
}

function closeMobileSidebar() {
    appShell.classList.remove("sidebar-open-mobile");
}
function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const isDark = theme === "dark";
    themeToggleLabel.textContent = isDark ? "Light Mode" : "Dark Mode";
    themeIconSun.style.display = isDark ? "inline" : "none";
    themeIconMoon.style.display = isDark ? "none" : "inline";
    if (hljsThemeLink) {
        hljsThemeLink.href = isDark
            ? "https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.10.0/styles/github-dark.min.css"
            : "https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.10.0/styles/github.min.css";
    }
}

// Storage helpers
function loadSettings() {
    try {
        const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
        if (raw) {
            const parsed = JSON.parse(raw);
            return {
                apiKey: parsed.apiKey || DEFAULT_API_KEY,
                model: parsed.model || DEFAULT_MODEL,
                systemInstruction:
                    typeof parsed.systemInstruction === "string"
                        ? parsed.systemInstruction
                        : DEFAULT_SYSTEM_INSTRUCTION,
                temperature:
                    typeof parsed.temperature === "number"
                        ? parsed.temperature
                        : DEFAULT_TEMPERATURE
            };
        }
    } catch (err) {
        console.warn("Failed to load settings:", err);
    }
     return {
        apiKey: DEFAULT_API_KEY,
        model: DEFAULT_MODEL,
        systemInstruction: DEFAULT_SYSTEM_INSTRUCTION,
        temperature: DEFAULT_TEMPERATURE
    };
}
function saveSettings() {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
}
function loadChats() {
    try {
        const raw = localStorage.getItem(STORAGE_KEYS.CHATS);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) return parsed;
        }
    } catch (err) {
        console.warn("Failed to load chats:", err);
    }
    return [];
}

function saveChats() {
    try {
        localStorage.setItem(STORAGE_KEYS.CHATS, JSON.stringify(chats));
        if (activeChatId) {
            localStorage.setItem(STORAGE_KEYS.ACTIVE_CHAT_ID, activeChatId);
        }
    } catch (err) {
        console.warn("Failed to persist chats (possibly storage quota exceeded):", err);
        showToast("Storage limit reached; older images may not be saved.");
    }
}
function getActiveChat() {
    return chats.find((c) => c.id === activeChatId) || null;
}

function createNewChat(shouldRender = true) {
    // Reuse an already-empty chat at the top instead of creating duplicates
    const existingEmpty = chats.find((c) => c.messages.length === 0);
    if (existingEmpty) {
        activeChatId = existingEmpty.id;
        saveChats();
        if (shouldRender) {
            renderChatList();
            renderMessages();
            promptInput.focus();
        }
        return;
    }

    const newChat = {
        id: "chat_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
        title: "New Chat",
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now()
    };
    chats.unshift(newChat);
    activeChatId = newChat.id;
    saveChats();
    if (shouldRender) {
        renderChatList();
        renderMessages();
        promptInput.focus();
    }
}
function switchChat(chatId) {
    if (chatId === activeChatId) return;
    if (isGenerating) stopGeneration();
    activeChatId = chatId;
    saveChats();
    renderChatList();
    renderMessages();
    closeMobileSidebar();
}

function deleteChat(chatId, event) {
    event.stopPropagation();
    const index = chats.findIndex((c) => c.id === chatId);
    if (index === -1) return;
    if (chatId === activeChatId && isGenerating) {
        stopGeneration();
    }
    chats.splice(index, 1);
    if (chats.length === 0) {
        createNewChat(false);
    } else if (chatId === activeChatId) {
        activeChatId = chats[0].id;
    }
    saveChats();
    renderChatList();
    renderMessages();
}

// Rendering
function renderChatList() {
    chatListEl.innerHTML = "";
    chats.forEach((chat) => {
        const item = document.createElement("div");
        item.className = "chat-item" + (chat.id === activeChatId ? " active" : "");
        item.setAttribute("role", "button");
        item.setAttribute("tabindex", "0");
        const icon = document.createElement("span");
        icon.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;

         const title = document.createElement("span");
        title.className = "chat-item-title";
        title.textContent = chat.title || "New Chat";
        const delBtn = document.createElement("button");
        delBtn.className = "chat-item-delete";
        delBtn.type = "button";
        delBtn.title = "Delete chat";
        delBtn.setAttribute("aria-label", "Delete chat");
        delBtn.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>`;
        delBtn.addEventListener("click", (e) => deleteChat(chat.id, e));
        item.append(icon, title, delBtn);
        item.addEventListener("click", () => switchChat(chat.id));
        item.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                switchChat(chat.id);
            }
        });
        chatListEl.appendChild(item);
    });
}
function renderMessages() {
    const chat = getActiveChat();
    resultEl.innerHTML = "";
    if (!chat || chat.messages.length === 0) {
        welcomeScreen.style.display = "block";
        return;
    }
    welcomeScreen.style.display = "none";
    chat.messages.forEach((msg, idx) => {
        const isLastModelMsg =
            msg.role === "model" && idx === chat.messages.length - 1 && !msg.isError;
        resultEl.appendChild(createMessageElement(msg, isLastModelMsg));
    });
    scrollToBottom();
}
function createMessageElement(msg, isLastModelMsg = false) {
    const row = document.createElement("div");
    row.className = `message-row ${msg.role}` + (msg.isError ? " error" : "");
    const avatar = document.createElement("div");
    avatar.className = `avatar ${msg.role === "user" ? "user" : "ai"}`;
    if (msg.role === "user") {
        avatar.textContent = "You";
    } else {
       avatar.innerHTML = `<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2L12 2Z"/></svg>`;
    }
    const wrap = document.createElement("div");
    wrap.className = "message-content-wrap";
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    if (msg.imageDataUrl) {
        const img = document.createElement("img");
        img.src = msg.imageDataUrl;
        img.alt = "Attached image";
        img.className = "message-image";
        bubble.appendChild(img);
    }
    if (msg.role === "user") {
        const textNode = document.createElement("div");
        textNode.textContent = msg.text || "";
        bubble.appendChild(textNode);
    } else if (msg.isError) {
        const errDiv = document.createElement("div");
         errDiv.textContent = msg.text;
        bubble.appendChild(errDiv);
    } else {
        const mdDiv = document.createElement("div");
        mdDiv.className = "markdown-body";
        mdDiv.innerHTML = renderSafeMarkdown(msg.text || "");
        enhanceCodeBlocks(mdDiv);
        bubble.appendChild(mdDiv);
    }
    wrap.appendChild(bubble);

    // Meta bar (time, copy, regenerate)
    const meta = document.createElement("div");
    meta.className = "message-meta";
    const timeSpan = document.createElement("span");
    timeSpan.textContent = formatTime(msg.timestamp);
    meta.appendChild(timeSpan);
    if (msg.text && !msg.isError) {
        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "meta-btn";
        copyBtn.textContent = "Copy";
        copyBtn.addEventListener("click", () => {
            navigator.clipboard.writeText(msg.text).then(() => {
                copyBtn.textContent = "Copied!";
                setTimeout(() => (copyBtn.textContent = "Copy"), 1500);
            });
        });
        meta.appendChild(copyBtn);
    }

     if (isLastModelMsg) {
        const regenBtn = document.createElement("button");
        regenBtn.type = "button";
        regenBtn.className = "meta-btn";
        regenBtn.textContent = "Regenerate";
        regenBtn.addEventListener("click", regenerateLastResponse);
        meta.appendChild(regenBtn);
    }
    if (msg.isError) {
        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "meta-btn";
        retryBtn.textContent = "Retry";
        retryBtn.addEventListener("click", retryAfterError);
        meta.appendChild(retryBtn);
    }
    wrap.appendChild(meta);
    row.append(avatar, wrap);
    return row;
}

function createTypingIndicatorElement() {
    const row = document.createElement("div");
    row.className = "message-row model";
    row.id = "typingIndicatorRow";
    const avatar = document.createElement("div");
    avatar.className = "avatar ai";
    avatar.innerHTML = `<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2L12 2Z"/></svg>`;
    const wrap = document.createElement("div");
    wrap.className = "message-content-wrap";
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.innerHTML = `<div class="typing-dots" aria-label="Gemini is thinking"><span></span><span></span><span></span></div>`;
    wrap.appendChild(bubble);
    row.append(avatar, wrap);
    return row;
}

function renderSafeMarkdown(markdownText) {
    const rawHtml =
        typeof marked !== "undefined"
            ? marked.parse(markdownText)
            : escapeHtml(markdownText).replace(/\n/g, "<br>");
    if (typeof DOMPurify !== "undefined") {
        return DOMPurify.sanitize(rawHtml);
    }
    return rawHtml;
}
function enhanceCodeBlocks(container) {
    container.querySelectorAll("pre").forEach((pre) => {
        const codeEl = pre.querySelector("code");
        if (!codeEl) return;
        if (typeof hljs !== "undefined") {
            hljs.highlightElement(codeEl);
        }

        const langMatch = codeEl.className.match(/language-([\w-]+)/);
        const lang = langMatch ? langMatch[1] : "code";
        const wrapper = document.createElement("div");
        wrapper.className = "code-block-wrapper";
        const header = document.createElement("div");
        header.className = "code-block-header";
        const langLabel = document.createElement("span");
        langLabel.textContent = lang;
        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "copy-code-btn";
        copyBtn.textContent = "Copy code";
        copyBtn.addEventListener("click", () => {
            navigator.clipboard.writeText(codeEl.innerText).then(() => {
                copyBtn.textContent = "Copied!";
                setTimeout(() => (copyBtn.textContent = "Copy code"), 1600);
            });
        });

                header.append(langLabel, copyBtn);
        pre.parentNode.insertBefore(wrapper, pre);
        wrapper.append(header, pre);
    });
}

// Sending & Gemini API Integration
async function handleSendMessage() {
    const text = promptInput.value.trim();
    if (!text && !pendingAttachment) return;
    const chat = getActiveChat();
    if (!chat) return;
    const userMsg = {
        role: "user",
        text: text || "Analyze this image.",
        timestamp: Date.now(),
        imageDataUrl: pendingAttachment?.dataUrl || null,
        imageBase64: pendingAttachment?.base64 || null,
        imageMimeType: pendingAttachment?.mimeType || null
    };
    // Set chat title on the first user message
    if (chat.messages.length === 0) {
        const titleSource = userMsg.text;
        chat.title =
            titleSource.length > 36 ? titleSource.slice(0, 36).trim() + "..." : titleSource;
    }

        chat.messages.push(userMsg);
    chat.updatedAt = Date.now();
    saveChats();
    promptInput.value = "";
    autoResizeTextarea();
    clearAttachment();
    updateSendButtonState();
    renderChatList();
    renderMessages();
    await requestGeminiReply(chat);
}

async function regenerateLastResponse() {
    if (isGenerating) return;
    const chat = getActiveChat();
    if (!chat || chat.messages.length === 0) return;
    const lastMsg = chat.messages[chat.messages.length - 1];
    if (lastMsg.role === "model") {
        chat.messages.pop();
        saveChats();
        renderMessages();
    }
    await requestGeminiReply(chat);
}
async function retryAfterError() {
    if (isGenerating) return;
    const chat = getActiveChat();
    if (!chat || chat.messages.length === 0) return;
    const lastMsg = chat.messages[chat.messages.length - 1];
    if (lastMsg.isError) {
        chat.messages.pop();
        saveChats();
        renderMessages();
    }
    await requestGeminiReply(chat);
}

async function requestGeminiReply(chat) {
    setGeneratingState(true);
    const typingRow = createTypingIndicatorElement();
    resultEl.appendChild(typingRow);
    scrollToBottom();
    activeAbortController = new AbortController();
    try {
        const model = settings.model || DEFAULT_MODEL;
        const apiKey = settings.apiKey || DEFAULT_API_KEY;
        // Build multi-turn contents array matching Gemini generateContent schema
        const contents = chat.messages
            .filter((m) => !m.isError)
            .map((m) => {
                const parts = [];
                if (m.text) {
                    parts.push({ text: m.text });
                }
                if (m.imageBase64 && m.imageMimeType) {
                    parts.push({
                        inline_data: {
                                                     mime_type: m.imageMimeType,
                            data: m.imageBase64
                        }
                    });
                }
                return {
                    role: m.role === "model" ? "model" : "user",
                    parts
                };
            });
        const payload = {
            contents,
            generationConfig: {
                temperature:
                    typeof settings.temperature === "number"
                        ? settings.temperature
                        : DEFAULT_TEMPERATURE
            }
        };
        if (settings.systemInstruction && settings.systemInstruction.trim()) {
            payload.system_instruction = {
                parts: [{ text: settings.systemInstruction.trim() }]
            };
        }

        // Preserve user's header structure ("Content-Type" + "X-goog-api-key")
        const myHeaders = new Headers();
        myHeaders.append("Content-Type", "application/json");
        myHeaders.append("X-goog-api-key", apiKey);
        const requestOptions = {
            method: "POST",
            headers: myHeaders,
            body: JSON.stringify(payload),
            redirect: "follow",
            signal: activeAbortController.signal
        };
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            model
        )}:generateContent`;
        const response = await fetch(endpoint, requestOptions);
        const result = await response.json();
        if (!response.ok) {
            const apiErrorMsg =
                result?.error?.message || `HTTP ${response.status} ${response.statusText}`;
            throw new Error(apiErrorMsg);
        }

         const replyText = extractCandidateText(result);
        if (!replyText) {
            const finishReason = result?.candidates?.[0]?.finishReason;
            throw new Error(
                finishReason
                    ? `No response text returned (finishReason: ${finishReason}).`
                    : "Empty response received from Gemini."
            );
        }
        chat.messages.push({
            role: "model",
            text: replyText,
            timestamp: Date.now()
        });
        chat.updatedAt = Date.now();
        saveChats();
    } catch (error) {
        if (error.name === "AbortError") {
            showToast("Generation stopped");
        } else {
            console.error("Gemini API Error:", error);
            chat.messages.push({
                role: "model",
                text: `Request failed: ${error.message}`,
                isError: true,
                timestamp: Date.now()
            });
            saveChats();
        }
        } finally {
        activeAbortController = null;
        setGeneratingState(false);
        renderMessages();
        promptInput.focus();
    }
}
function extractCandidateText(result) {
    const parts = result?.candidates?.[0]?.content?.parts;
    if (!Array.isArray(parts)) return "";
    return parts
        .filter((p) => typeof p.text === "string")
        .map((p) => p.text)
        .join("\n\n")
        .trim();
}
function stopGeneration() {
    if (activeAbortController) {
        activeAbortController.abort();
    }
}

function setGeneratingState(generating) {
    isGenerating = generating;
    sendBtn.hidden = generating;
    stopBtn.hidden = !generating;
    promptInput.disabled = generating;
    attachBtn.disabled = generating;
    updateSendButtonState();
}
// Image attachment handling
function handleImageFile(file) {
    if (!file.type.startsWith("image/")) {
        showToast("Please select a valid image file");
        return;
    }
    const maxBytes = 6 * 1024 * 1024; // 6 MB limit for browser storage & API comfort
    if (file.size > maxBytes) {
        showToast("Image must be under 6 MB");
        return;
    }

    const reader = new FileReader();
    reader.onload = () => {
        const dataUrl = reader.result;
        const base64 = String(dataUrl).split(",")[1];
        pendingAttachment = {
            name: file.name || "pasted-image.png",
            mimeType: file.type,
            base64,
            dataUrl
        };
        attachmentThumb.src = dataUrl;
        attachmentName.textContent = pendingAttachment.name;
        attachmentPreview.hidden = false;
        updateSendButtonState();
    };
    reader.readAsDataURL(file);
}
function clearAttachment() {
    pendingAttachment = null;
    attachmentPreview.hidden = true;
    attachmentThumb.src = "";
    attachmentName.textContent = "";
    updateSendButtonState();
}

// Settings modal helpers
function openSettingsModal() {
    populateSettingsForm();
    settingsModal.hidden = false;
    apiKeyInput.focus();
}
function closeSettingsModal() {
    settingsModal.hidden = true;
    apiKeyInput.type = "password";
    toggleApiKeyVisBtn.textContent = "Show";
}
function populateSettingsForm() {
    apiKeyInput.value = settings.apiKey || DEFAULT_API_KEY;
    systemInstructionInput.value = settings.systemInstruction ?? DEFAULT_SYSTEM_INSTRUCTION;
    const temp =
        typeof settings.temperature === "number" ? settings.temperature : DEFAULT_TEMPERATURE;
    temperatureInput.value = String(temp);
    temperatureValue.textContent = String(temp);
}
// Export active chat
function exportActiveChat() {
    const chat = getActiveChat();
    if (!chat || chat.messages.length === 0) {
        showToast("Nothing to export yet");
        return;
    }

    const lines = [`# ${chat.title || "Personal Chatbot"}\n`];
    chat.messages.forEach((m) => {
        if (m.isError) return;
        const speaker = m.role === "user" ? "User" : "Gemini";
        lines.push(`## ${speaker} (${formatTime(m.timestamp)})\n\n${m.text}\n`);
    });
    const blob = new Blob([lines.join("\n---\n\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(chat.title || "chat").replace(/[^a-z0-9_-]+/gi, "_")}.md`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Chat exported as Markdown");
}

// UI utilities
function canSend() {
    return promptInput.value.trim().length > 0 || pendingAttachment !== null;
}
function updateSendButtonState() {
    sendBtn.disabled = isGenerating || !canSend();
}
function autoResizeTextarea() {
    promptInput.style.height = "auto";
    promptInput.style.height = Math.min(promptInput.scrollHeight, 180) + "px";
}
function scrollToBottom() {
    chatContainer.scrollTop = chatContainer.scrollHeight;
}
function formatTime(ts) {
    if (!ts) return "";
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function escapeHtml(str) {
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}
let toastTimer = null;
function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toastEl.classList.remove("show");
    }, 2400);
}

        
        

