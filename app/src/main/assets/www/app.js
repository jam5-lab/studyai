function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2600);
}

const STORAGE_CHATS = "studyai_chats_v2";
const STORAGE_GEMINI = "studyai_gemini_key";
const STORAGE_GROQ = "studyai_groq_key";

let currentMode = "chat";
let chats = [];
let activeChatId = null;
let busy = false;
let lastGeneratedImageDataUrl = "";
let lastDocData = null; // { type: 'slides'|'research', title, slides: [{title, bullets}], text }
let lastVideoBase64 = "";

const MODE_PROMPTS = {
  chat: "أنت StudyAi، مساعد ذكاء اصطناعي ذكي وودود باللغة العربية. أجب بوضوح ودقة.",
  research: "أنت StudyAi، باحث أكاديمي. اكتب بحثاً منظماً بعناوين واضحة ومقدمة ومحاور وخاتمة باللغة العربية.",
  explain: "أنت StudyAi. اشرح المفهوم المطلوب بأسلوب مبسّط ومنظم مع مثال عملي واضح بالعربية.",
  summarize: "أنت StudyAi. لخّص النص أو الموضوع التالي في نقاط مركّزة وواضحة.",
  quiz: "أنت StudyAi. أنشئ 4 أسئلة اختيار من متعدد مع الإجابات الصحيحة وشرح مختصر لكل إجابة."
};

function loadState() {
  try { chats = JSON.parse(localStorage.getItem(STORAGE_CHATS) || "[]"); } catch (_) { chats = []; }
  if (!chats.length) createChatObject();
  else activeChatId = chats[0].id;
  document.getElementById("geminiKeyInput").value = localStorage.getItem(STORAGE_GEMINI) || "";
  document.getElementById("groqKeyInput").value = localStorage.getItem(STORAGE_GROQ) || "";
  updateStatusLabel();
}

function saveChats() {
  try { localStorage.setItem(STORAGE_CHATS, JSON.stringify(chats.slice(0, 30))); } catch (_) {}
}

function updateStatusLabel() {
  const hasKey = !!(localStorage.getItem(STORAGE_GEMINI) || "").trim();
  document.getElementById("statusSub").textContent = hasKey
    ? "استوديو StudyAi · متصل بوضع Gemini ⚡"
    : "استوديو الذكاء الاصطناعي المجاني ✨";
}

function switchTab(tab) {
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".panel").forEach(p => p.classList.toggle("active", p.id === "panel-" + tab));
}

function createChatObject() {
  const c = { id: "c_" + Date.now(), title: "محادثة جديدة", messages: [] };
  chats.unshift(c);
  activeChatId = c.id;
  saveChats();
  return c;
}

function getActiveChat() {
  return chats.find(c => c.id === activeChatId) || chats[0] || createChatObject();
}

function newChat() {
  if (busy) return;
  switchTab("chat");
  createChatObject();
  renderChat();
}

function setMode(mode) {
  currentMode = mode;
  document.querySelectorAll(".mode-pill").forEach(p => p.classList.toggle("active", p.dataset.mode === mode));
}

function autoResize(el) {
  el.style.height = "auto";
  el.style.height = Math.min(el.scrollHeight, 110) + "px";
}

function escapeHtml(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function formatMessage(text) {
  let html = escapeHtml(text);
  html = html.replace(/```([\s\S]*?)```/g, (_, code) => "<pre>" + code.trim() + "</pre>");
  html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
  html = html.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  return html;
}

function renderChat() {
  const box = document.getElementById("chat");
  const c = getActiveChat();
  if (!c.messages.length) {
    box.innerHTML = `
      <div class="welcome">
        <img src="./bot.png" alt="StudyAi">
        <h2>أهلاً بكِ في StudyAi ✨</h2>
        <p>استوديو ذكاء اصطناعي مجاني: محادثة وبحوث، تصميم صور، عروض بوربوينت وPDF، وتفريغ الصوت.</p>
        <button type="button" class="qp" onclick="useQuickPrompt('اكتب لي بحثاً مختصراً ومنظماً عن الأمن السيبراني')">📚 اكتب لي بحثاً منظماً عن الأمن السيبراني</button>
        <button type="button" class="qp" onclick="switchTab('images')">🎨 انتقل إلى مصمم الصور بالذكاء الاصطناعي</button>
        <button type="button" class="qp" onclick="switchTab('docs')">📄 اصنع عرض بوربوينت PPTX أو ملف PDF</button>
      </div>`;
    return;
  }
  box.innerHTML = c.messages.map((m, idx) => `
    <div class="msg-row ${m.role === 'user' ? 'user' : 'ai'}">
      <div class="bubble">${m.role === 'user' ? escapeHtml(m.text) : formatMessage(m.text)}</div>
      ${m.role === 'ai' ? `<div><button type="button" class="copy-btn" onclick="copyMsg(${idx})">📋 نسخ</button></div>` : ""}
    </div>
  `).join("");
  box.scrollTop = box.scrollHeight;
}

function copyMsg(idx) {
  const txt = getActiveChat().messages[idx]?.text || "";
  if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
}

function useQuickPrompt(text) {
  const input = document.getElementById("promptInput");
  input.value = text;
  autoResize(input);
  sendMessage();
}

async function askAi(messages, sysPrompt) {
  const geminiKey = (localStorage.getItem(STORAGE_GEMINI) || "").trim();
  if (geminiKey) {
    const contents = messages.slice(-8).map(m => ({
      role: m.role === "user" ? "user" : "model",
      parts: [{ text: m.text }]
    }));
    const url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + encodeURIComponent(geminiKey);
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: sysPrompt }] }, contents })
    });
    if (!resp.ok) throw new Error("Gemini HTTP " + resp.status);
    const data = await resp.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
  }
  const apiMsgs = [{ role: "system", content: sysPrompt }, ...messages.slice(-8).map(m => ({
    role: m.role === "user" ? "user" : "assistant",
    content: m.text
  }))];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 28000);
  let resp;
  try {
    resp = await fetch("https://text.pollinations.ai/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: apiMsgs, model: "openai", private: true }),
      signal: ctrl.signal
    });
  } finally {
    clearTimeout(timer);
  }
  if (!resp.ok) throw new Error("HTTP " + resp.status);
  return (await resp.text()).trim();
}

async function sendMessage(e) {
  if (e) e.preventDefault();
  if (busy) return;
  const input = document.getElementById("promptInput");
  const text = input.value.trim();
  if (!text) return;

  input.value = "";
  autoResize(input);
  const chatObj = getActiveChat();
  if (!chatObj.messages.length) chatObj.title = text.slice(0, 34) + (text.length > 34 ? "…" : "");
  chatObj.messages.push({ role: "user", text });
  saveChats();
  renderChat();

  busy = true;
  document.getElementById("sendBtn").disabled = true;

  const box = document.getElementById("chat");
  const typingRow = document.createElement("div");
  typingRow.className = "msg-row ai";
  typingRow.innerHTML = '<div class="bubble"><div class="typing"><span></span><span></span><span></span></div> <span style="font-size:11.5px;color:#6f688d;margin-right:6px">يكتب الرد الآن...</span></div>';
  box.appendChild(typingRow);
  box.scrollTop = box.scrollHeight;

  let reply = "";
  try {
    reply = await askAi(chatObj.messages, MODE_PROMPTS[currentMode] || MODE_PROMPTS.chat);
  } catch (_) {
    reply = "تعذر الاتصال بالخادم الآن. تأكدي من اتصال الإنترنت ثم حاولي مرة أخرى.";
  }

  typingRow.remove();
  chatObj.messages.push({ role: "ai", text: reply || "لم يصل رد، جربي مرة أخرى." });
  saveChats();
  renderChat();
  busy = false;
  document.getElementById("sendBtn").disabled = false;
}

/* ================= 2. AI Image Studio ================= */
async function generateImageAi() {
  const raw = document.getElementById("imgPrompt").value.trim();
  if (!raw) return;
  const style = document.getElementById("imgStyle").value;
  const ratio = document.getElementById("imgRatio").value.split("x");
  const btn = document.getElementById("imgGenBtn");
  const box = document.getElementById("imgPreviewBox");
  const saveBtn = document.getElementById("imgSaveBtn");

  btn.disabled = true;
  btn.textContent = "⏳ جارٍ التصميم...";
  saveBtn.style.display = "none";
  box.innerHTML = '<span class="muted">جاري توليد الصورة بالذكاء الاصطناعي...</span>';

  try {
    let enPrompt = raw;
    if (/[\u0600-\u06FF]/.test(raw)) {
      enPrompt = await askAi([{ role: "user", text: raw }], "Translate this image description into a concise, vivid English image generation prompt. Return ONLY the English prompt.");
    }
    const fullPrompt = style ? `${enPrompt}, ${style}` : enPrompt;
    const seed = Math.floor(Math.random() * 999999);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(fullPrompt)}?width=${ratio[0]}&height=${ratio[1]}&seed=${seed}&nologo=true`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error("Image fetch failed");
    const blob = await resp.blob();
    const reader = new FileReader();
    reader.onloadend = () => {
      lastGeneratedImageDataUrl = reader.result;
      box.innerHTML = `<img src="${lastGeneratedImageDataUrl}" alt="StudyAi Image">`;
      saveBtn.style.display = "inline-block";
    };
    reader.readAsDataURL(blob);
  } catch (_) {
    box.innerHTML = '<span class="muted">تعذر توليد الصورة الآن، تأكدي من الإنترنت وجربي وصفاً آخر.</span>';
  } finally {
    btn.disabled = false;
    btn.textContent = "✨ تصميم الصورة";
  }
}

function saveGeneratedImage() {
  if (!lastGeneratedImageDataUrl) return;
  saveFileUniversal(lastGeneratedImageDataUrl, `StudyAi-Image-${Date.now()}.png`, "image/png");
}

/* ================= 3. Documents & Presentations (PPTX / PDF / HTML / TXT) ================= */
async function generateDocAi() {
  const topic = document.getElementById("docTopic").value.trim();
  const type = document.getElementById("docType").value;
  if (!topic) return;

  const btn = document.getElementById("docGenBtn");
  const preview = document.getElementById("docPreviewArea");
  const exportRow = document.getElementById("docExportRow");
  btn.disabled = true;
  btn.textContent = "⏳ جارٍ الإنشاء...";
  exportRow.style.display = "none";
  preview.innerHTML = '<span class="muted">جاري إعداد المحتوى وتنسيقه...</span>';

  try {
    if (type === "slides") {
      const prompt = `أنشئ عرضاً تقديمياً احترافياً بالعربية حول: "${topic}".
أعد النتيجة بصيغة JSON فقط بدون أي نص إضافي أو markdown، بهذا الشكل:
{"title":"عنوان العرض","slides":[{"title":"عنوان الشريحة","bullets":["نقطة 1","نقطة 2","نقطة 3"]}]}`;
      const raw = await askAi([{ role: "user", text: prompt }], "You return ONLY valid raw JSON.");
      const cleaned = raw.replace(/```json|```/g, "").trim();
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned);
      lastDocData = { type: "slides", title: parsed.title || topic, slides: parsed.slides || [], text: "" };
      preview.innerHTML = `<h2 style="margin-top:0;color:#4b35b8">${escapeHtml(lastDocData.title)}</h2>` +
        lastDocData.slides.map((s, i) => `
          <div class="slide-card">
            <h4>شريحة ${i + 1}: ${escapeHtml(s.title)}</h4>
            <ul>${(s.bullets || []).map(b => `<li>${escapeHtml(b)}</li>`).join("")}</ul>
          </div>
        `).join("");
    } else {
      const text = await askAi([{ role: "user", text: topic }], MODE_PROMPTS.research);
      lastDocData = { type: "research", title: topic, slides: [], text };
      preview.innerHTML = `<h2 style="margin-top:0;color:#4b35b8">${escapeHtml(topic)}</h2><div>${formatMessage(text)}</div>`;
    }
    exportRow.style.display = "flex";
  } catch (_) {
    preview.innerHTML = '<span class="muted">تعذر إنشاء الملف الآن. حاولي مجدداً.</span>';
  } finally {
    btn.disabled = false;
    btn.textContent = "⚡ إنشاء بالذكاء الاصطناعي";
  }
}

async function exportPptx() {
  if (!lastDocData || typeof PptxGenJS === "undefined") return;
  const pptx = new PptxGenJS();
  pptx.rtlMode = true;
  pptx.title = lastDocData.title;

  const cover = pptx.addSlide();
  cover.background = { color: "3C2B87" };
  cover.addText(lastDocData.title, { x: 0.7, y: 2.0, w: 8.6, h: 1.4, fontSize: 30, bold: true, color: "FFFFFF", align: "center", rtlMode: true });
  cover.addText("تم التصميم بواسطة StudyAi", { x: 0.7, y: 3.6, w: 8.6, h: 0.6, fontSize: 14, color: "E4DCFF", align: "center", rtlMode: true });

  const slidesList = lastDocData.slides.length
    ? lastDocData.slides
    : lastDocData.text.split(/\n\n+/).slice(0, 8).map((chunk, idx) => ({
        title: `قسم ${idx + 1}`,
        bullets: chunk.split("\n").filter(Boolean).slice(0, 5)
      }));

  slidesList.forEach((s, idx) => {
    const slide = pptx.addSlide();
    slide.background = { color: "F8F6FF" };
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 10, h: 0.9, fill: { color: "7254F5" } });
    slide.addText(`${idx + 1}. ${s.title}`, { x: 0.5, y: 0.15, w: 9.0, h: 0.6, fontSize: 20, bold: true, color: "FFFFFF", align: "right", rtlMode: true });
    const bulletText = (s.bullets || []).map(b => `• ${b}`).join("\n");
    slide.addText(bulletText, { x: 0.6, y: 1.2, w: 8.8, h: 4.0, fontSize: 16, color: "1E1938", align: "right", valign: "top", rtlMode: true });
  });

  const b64 = await pptx.write({ outputType: "base64" });
  saveFileUniversal(b64, `StudyAi-${Date.now()}.pptx`, "application/vnd.openxmlformats-officedocument.presentationml.presentation");
}

function exportPdf() {
  if (!lastDocData) return;
  if (window.AndroidBridge && window.AndroidBridge.printPdf) {
    window.AndroidBridge.printPdf(lastDocData.title || "StudyAi");
  } else {
    window.print();
  }
}

function exportHtmlDoc() {
  if (!lastDocData) return;
  const content = document.getElementById("docPreviewArea").innerHTML;
  const fullHtml = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${escapeHtml(lastDocData.title)}</title><style>body{font-family:Tahoma,sans-serif;max-width:820px;margin:30px auto;padding:20px;line-height:1.8;color:#1e1938;background:#fbf9ff}.slide-card{background:#fff;border:1px solid #e4dcff;border-radius:14px;padding:16px;margin:12px 0}</style></head><body>${content}</body></html>`;
  const b64 = btoa(unescape(encodeURIComponent(fullHtml)));
  saveFileUniversal(b64, `StudyAi-${Date.now()}.html`, "text/html");
}

function exportTxtDoc() {
  if (!lastDocData) return;
  const plain = lastDocData.slides.length
    ? lastDocData.title + "\n\n" + lastDocData.slides.map((s, i) => `${i + 1}. ${s.title}\n` + (s.bullets || []).map(b => `- ${b}`).join("\n")).join("\n\n")
    : lastDocData.title + "\n\n" + lastDocData.text;
  const b64 = btoa(unescape(encodeURIComponent(plain)));
  saveFileUniversal(b64, `StudyAi-${Date.now()}.txt`, "text/plain");
}

/* ================= 4. Voice & Video Transcription ================= */
function startVoiceCapture() {
  const lang = document.getElementById("voiceLang").value;
  if (window.AndroidBridge && window.AndroidBridge.startVoiceInput) {
    window.AndroidBridge.startVoiceInput(lang);
    return;
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    showToast("التعرف الصوتي متاح داخل تطبيق الأندرويد أو متصفح Chrome.");
    return;
  }
  const rec = new SR();
  rec.lang = lang;
  rec.onresult = ev => {
    const box = document.getElementById("transcriptBox");
    box.value += (box.value ? " " : "") + ev.results[0][0].transcript;
  };
  rec.start();
}

window.onNativeVoiceResult = function(text) {
  if (!text) return;
  const box = document.getElementById("transcriptBox");
  box.value += (box.value ? "\n" : "") + text;
};

async function summarizeTranscript() {
  const txt = document.getElementById("transcriptBox").value.trim();
  if (!txt) return;
  switchTab("chat");
  setMode("summarize");
  useQuickPrompt(txt);
}

function copyTranscript() {
  const txt = document.getElementById("transcriptBox").value;
  if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
}

async function transcribeMediaFile() {
  const file = document.getElementById("mediaFileInput").files?.[0];
  const groqKey = (localStorage.getItem(STORAGE_GROQ) || "").trim();
  if (!file) { showToast("اختاري ملف فيديو أو صوت أولاً."); return; }
  if (!groqKey) {
    showToast("لتفريغ ملفات الفيديو/الصوت، أضيفي مفتاح Groq API المجاني في الإعدادات (⚙️) أولاً.");
    openModal("settingsModal");
    return;
  }
  const btn = document.getElementById("transcribeMediaBtn");
  btn.disabled = true;
  btn.textContent = "⏳ جارٍ استخراج النص...";
  try {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("model", "whisper-large-v3");
    const resp = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { "Authorization": "Bearer " + groqKey },
      body: fd
    });
    if (!resp.ok) throw new Error("Groq HTTP " + resp.status);
    const data = await resp.json();
    document.getElementById("transcriptBox").value = data.text || "";
  } catch (_) {
    showToast("تعذر تفريغ الملف. تأكدي من صحة مفتاح Groq وحجم الملف (أقل من 25MB).");
  } finally {
    btn.disabled = false;
    btn.textContent = "📝 استخراج النص من الملف";
  }
}

/* ================= 5. Slideshow Video Maker ================= */
async function createSlideshowVideo() {
  const files = Array.from(document.getElementById("videoImagesInput").files || []);
  if (!files.length) { showToast("اختاري صورة واحدة على الأقل."); return; }
  const title = document.getElementById("videoTitleInput").value.trim();
  const btn = document.getElementById("makeVideoBtn");
  const saveBtn = document.getElementById("saveVideoBtn");
  const box = document.getElementById("videoPreviewBox");

  if (typeof MediaRecorder === "undefined") {
    showToast("تسجيل الفيديو غير مدعوم على هذا الجهاز.");
    return;
  }

  btn.disabled = true;
  btn.textContent = "⏳ جارٍ صناعة الفيديو...";
  saveBtn.style.display = "none";

  try {
    const imgs = await Promise.all(files.map(f => new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = rej;
      img.src = URL.createObjectURL(f);
    })));

    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 720;
    const ctx = canvas.getContext("2d");

    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
    const chunks = [];
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };

    const donePromise = new Promise(resolve => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
    });

    recorder.start();
    const framesPerImg = 60; // ~2 seconds per slide
    for (const img of imgs) {
      for (let f = 0; f < framesPerImg; f++) {
        ctx.fillStyle = "#1e1938";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const scale = Math.min(canvas.width / img.width, canvas.height / img.height) * (1 + f * 0.001);
        const w = img.width * scale, h = img.height * scale;
        ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
        if (title) {
          ctx.fillStyle = "rgba(30, 25, 56, 0.72)";
          ctx.fillRect(0, canvas.height - 90, canvas.width, 90);
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 28px Tahoma, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(title, canvas.width / 2, canvas.height - 36);
        }
        await new Promise(r => setTimeout(r, 33));
      }
    }
    recorder.stop();
    const videoBlob = await donePromise;
    const reader = new FileReader();
    reader.onloadend = () => {
      lastVideoBase64 = reader.result;
      box.innerHTML = `<video controls playsinline src="${lastVideoBase64}"></video>`;
      saveBtn.style.display = "inline-block";
    };
    reader.readAsDataURL(videoBlob);
  } catch (_) {
    box.innerHTML = '<span class="muted">تعذر إنشاء الفيديو على هذا المتصفح.</span>';
  } finally {
    btn.disabled = false;
    btn.textContent = "🎬 إنشاء الفيديو";
  }
}

function saveCreatedVideo() {
  if (!lastVideoBase64) return;
  saveFileUniversal(lastVideoBase64, `StudyAi-Video-${Date.now()}.webm`, "video/webm");
}

/* ================= Universal File Saver & Modals ================= */
function saveFileUniversal(base64OrDataUrl, fileName, mimeType) {
  if (window.AndroidBridge && window.AndroidBridge.saveBase64File) {
    window.AndroidBridge.saveBase64File(base64OrDataUrl, fileName, mimeType);
    return;
  }
  const url = base64OrDataUrl.startsWith("data:") ? base64OrDataUrl : `data:${mimeType};base64,${base64OrDataUrl}`;
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function openModal(id) {
  if (id === "historyModal") renderHistory();
  document.getElementById(id).classList.add("open");
}

function closeModal(id) {
  document.getElementById(id).classList.remove("open");
}

function renderHistory() {
  const list = document.getElementById("historyList");
  list.innerHTML = chats.map(c => `
    <div class="history-item">
      <button type="button" class="open-h" onclick="switchChat('${c.id}')">${escapeHtml(c.title)}</button>
      <button type="button" class="del-h" onclick="deleteChat('${c.id}')">حذف</button>
    </div>
  `).join("");
}

function switchChat(id) {
  activeChatId = id;
  closeModal("historyModal");
  switchTab("chat");
  renderChat();
}

function deleteChat(id) {
  chats = chats.filter(c => c.id !== id);
  if (!chats.length) createChatObject();
  else if (activeChatId === id) activeChatId = chats[0].id;
  saveChats();
  renderHistory();
  renderChat();
}

function saveSettings() {
  const gVal = document.getElementById("geminiKeyInput").value.trim();
  const grVal = document.getElementById("groqKeyInput").value.trim();
  try {
    if (gVal) localStorage.setItem(STORAGE_GEMINI, gVal); else localStorage.removeItem(STORAGE_GEMINI);
    if (grVal) localStorage.setItem(STORAGE_GROQ, grVal); else localStorage.removeItem(STORAGE_GROQ);
  } catch (_) {}
  updateStatusLabel();
  closeModal("settingsModal");
}

loadState();
renderChat();

function previewSelectedMedia() {
  const file = document.getElementById("mediaFileInput")?.files?.[0];
  const wrap = document.getElementById("mediaPlayerWrap");
  if (!file || !wrap) return;
  const url = URL.createObjectURL(file);
  const isVideo = file.type.startsWith("video/");
  wrap.style.display = "block";
  wrap.innerHTML = isVideo
    ? `<video controls playsinline style="width:100%;max-height:240px;border-radius:12px" src="${url}"></video>`
    : `<audio controls style="width:100%" src="${url}"></audio>`;
  showToast("تم تحميل الملف! شغّليه واضغطي تسجيل كلام مباشر 🎤");
}
