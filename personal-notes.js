(() => {
  const published = document.currentScript.hasAttribute("data-published");
  if (!published && new URLSearchParams(location.search).get("notes") !== "1") return;

  const previewPath = "scene/network.py";
  const key = "particlegs.personal-notes.v1";
  const lineCounts = new Map();
  for (const [name, file] of byPath) {
    if (typeof file.text === "string") lineCounts.set(name, file.text.split("\n").length);
  }
  const noteKey = note => JSON.stringify([note.path, note.start]);
  let notes = [];
  let editing = null;

  const styles = document.createElement("style");
  styles.textContent = `
    #personal-notes { width: min(36rem, 92vw); max-height: 85vh; padding: 1.25rem;
      border: 1px solid #fff; border-radius: 22px; background: rgba(237,243,255,.94);
      color: #242f49; box-shadow: 0 18px 65px #1f31524d; backdrop-filter: blur(14px); }
    #personal-notes::backdrop { background: #25345759; }
    #personal-notes header, #personal-notes footer, #note-card header, #note-card footer { display:flex; align-items:center; gap:.55rem; flex-wrap:wrap; }
    #personal-notes h2 { margin:0 auto 0 0; font-size:1.1rem; }
    #personal-notes label { display:block; margin:.7rem 0; }
    #note-card { position:fixed; z-index:100; width:min(25rem, calc(100vw - 24px)); max-height:45dvh; overflow:auto;
      padding:14px 16px; border:1px solid #fff; border-radius:16px; background:rgba(235,243,255,.94);
      color:#242f49; box-shadow:0 10px 32px #16274655; backdrop-filter:blur(16px); }
    #note-card h2 { margin:0 auto 0 0; font-size:1rem; }
    #note-card textarea { box-sizing:border-box; width:100%; padding:.55rem .65rem; resize:vertical;
      min-height:5rem; font:inherit; color:inherit; border:1px solid #9aaed2; border-radius:8px; background:#fff; }
    #note-card form, #note-card [data-text] { margin-top:.65rem; }
    #note-card [data-text] { white-space:pre-wrap; overflow-wrap:anywhere; }
    #note-card [role=status]:empty { display:none; }
    #personal-notes button, #note-card button { font:inherit; cursor:pointer; border:1px solid #aab9d6; border-radius:8px; background:#f9fbff; color:inherit; padding:.28rem .6rem; }
    #note-card button[data-primary] { background:#364f89; color:white; }
    #note-card [data-delete] { margin-left:auto; color:#783545; }
    #personal-notes article { display:flex; align-items:baseline; gap:.5rem; padding:.5rem 0; border-bottom:1px solid #c9d5ec; }
    #personal-notes article button:first-child { flex:1; min-width:0; text-align:left; overflow-wrap:anywhere; white-space:pre-wrap; }
    #personal-notes [role=status] { font-size:.9rem; }
    #code.has-personal-notes { --source-gutter: calc(5ch + 24px); }
    #code.has-personal-notes.has-source-folds { --source-gutter: calc(5ch + 1.55rem + 24px); }
    #code.has-personal-notes .num { padding-right:33px; }
    .personal-note-pin { position:absolute; right:5px; top:50%; transform:translateY(-50%); padding:0;
      width:18px; height:18px; line-height:16px; border:1px solid transparent; border-radius:5px;
      background:#38486b; color:#e4edff; cursor:pointer; opacity:0; }
    .row:hover .personal-note-pin, .row.current .personal-note-pin, .personal-note-pin:focus-visible,
    .personal-note-pin[data-saved] { opacity:1; }
    .personal-note-pin[data-saved] { background:#4666a8; border-color:#a6bee9; }
    #code .src { user-select:text; cursor:text; }
    #code.personal-range-mode .row, #code.personal-range-mode .src {
      user-select:none; cursor:crosshair; touch-action:none;
    }
    #code .row.personal-range-selected { background:#3a507e; }
    @media (hover:none) { .personal-note-pin { opacity:1; } }
  `;
  document.head.append(styles);

  const launch = add(document.querySelector(".mast-actions"), "button", "我的批注", "utility");
  launch.type = "button";
  launch.setAttribute("aria-haspopup", "dialog");
  const dialog = add(document.body, "dialog", null);
  dialog.id = "personal-notes";
  dialog.setAttribute("aria-labelledby", "personal-notes-title");
  dialog.innerHTML = `
    <header><h2 id="personal-notes-title">我的批注</h2><button type="button" data-close>关闭</button></header>
    <p role="status"></p>
    <section data-list>
      <label><input type="checkbox" data-all> 显示全部文件</label>
      <div data-entries></div>
      <footer><button type="button" data-export>导出批注</button><button type="button" data-import>导入批注</button>
      <input type="file" accept=".json,application/json" hidden></footer>
    </section>`;
  const card = add(document.body, "section");
  card.id = "note-card";
  card.hidden = true;
  card.setAttribute("role", "region");
  card.setAttribute("aria-labelledby", "note-card-title");
  card.innerHTML = `
    <header><h2 id="note-card-title" tabindex="-1"></h2><button type="button" data-dismiss aria-label="关闭批注">×</button></header>
    <p role="status"></p>
    <div data-view><p data-text></p><footer><button type="button" data-edit>编辑</button>
      <button type="button" data-delete>删除</button></footer></div>
    <form hidden>
      <textarea aria-label="批注内容" placeholder="记下你的理解或疑问" required maxlength="10000"></textarea>
      <footer><button data-primary>保存</button><button type="button" data-cancel>取消</button></footer>
    </form>`;
  const find = selector => dialog.querySelector(selector);
  const status = find("[role=status]");
  const entries = find("[data-entries]");
  const cardFind = selector => card.querySelector(selector);
  const editor = cardFind("form");
  const cardStatus = cardFind("[role=status]");
  const body = editor.querySelector("textarea");
  const all = find("[data-all]");
  const file = find('input[type="file"]');

  function validate(data) {
    if (data?.version !== 1 || !Array.isArray(data.notes) || !data.notes.every(note =>
      lineCounts.has(note?.path) && Number.isInteger(note.start) && Number.isInteger(note.end) &&
      note.start >= 1 && note.end >= note.start && note.end <= lineCounts.get(note.path) &&
      typeof note.text === "string" && note.text.trim() && note.text.length <= 10000)) {
      throw new Error("批注文件格式无效。");
    }
    return data.notes;
  }

  try {
    const saved = localStorage.getItem(key);
    if (saved) notes = validate(JSON.parse(saved));
  } catch {
    status.textContent = "无法读取浏览器中的批注。";
  }

  function persist(next) {
    try {
      localStorage.setItem(key, JSON.stringify({version: 1, notes: next}));
    } catch {
      (card.hidden ? status : cardStatus).textContent = "无法保存。请检查浏览器是否允许本页面存储数据。";
      return false;
    }
    notes = next;
    markRows();
    return true;
  }

  function markRows() {
    const path = activeFile?.path;
    if (currentNote && currentNote.path !== path) closeCard();
    dragButton.hidden = !lineCounts.has(path) || (!published && path !== previewPath);
    code.classList.toggle("has-personal-notes", !dragButton.hidden);
    if (dragButton.hidden) {
      stopDrag();
      closeCard();
      return;
    }
    for (const row of rows) {
      const line = Number(row.dataset.line);
      let pin = row.querySelector(".personal-note-pin");
      if (!pin) {
        pin = add(row.querySelector(".num"), "button", null, "personal-note-pin");
        pin.type = "button";
        pin.onclick = event => {
          event.stopPropagation();
          const saved = notes.find(note => note.path === path && note.start === line);
          openEditor(saved || {path, start: line, end: line, text: ""}, Boolean(saved));
        };
      }
      const saved = notes.some(note => note.path === path && note.start === line);
      pin.toggleAttribute("data-saved", saved);
      pin.textContent = saved ? "●" : "+";
      pin.title = saved ? `查看第 ${line} 行批注` : `给第 ${line} 行写批注`;
      pin.setAttribute("aria-label", pin.title);
    }
  }

  function showList(message = "") {
    closeCard();
    status.textContent = message;
    entries.replaceChildren();
    const visible = notes.filter(note => all.checked || note.path === activeFile?.path);
    if (!visible.length) add(entries, "p", "这里还没有批注。打开源码后，可在行号旁点「＋」。");
    for (const note of visible.sort((a,b) => a.path.localeCompare(b.path) || a.start - b.start)) {
      const entry = add(entries, "article");
      add(entry, "button", `${note.path} · ${lineLabel(note)}\n${note.text}`).onclick = () => {
        dialog.close();
        jumpToSource(note.path, note.start);
        openEditor(note, true);
      };
    }
    if (!dialog.open) dialog.showModal();
  }

  let currentNote = null;
  const title = cardFind("h2");

  function lineLabel(note) {
    return `第 ${note.start === note.end ? note.start : note.start + "–" + note.end} 行`;
  }

  function placeCard() {
    if (card.hidden) return;
    const pane = code.getBoundingClientRect();
    const row = rows[currentNote.end - 1]?.getBoundingClientRect();
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    const right = Math.min(innerWidth, pane.right);
    const bottom = Math.min(innerHeight, pane.bottom);
    const top = Math.max(12, pane.top);
    let y = bottom - height - 12;
    if (innerWidth > 650 && row && row.bottom >= top && row.bottom + height + 16 <= bottom) {
      y = row.bottom + 8;
    } else if (innerWidth > 650 && row && row.top - height - 8 >= top && row.top <= bottom) {
      y = row.top - height - 8;
    }
    card.style.left = Math.max(12, right - width - 12) + "px";
    card.style.top = Math.max(12, y) + "px";
  }

  function closeCard() {
    card.hidden = true;
    currentNote = editing = null;
  }

  function openEditor(note, saved, edit = !saved) {
    currentNote = note;
    editing = saved ? note : null;
    title.textContent = lineLabel(note);
    cardStatus.textContent = "";
    editor.hidden = !edit;
    cardFind("[data-view]").hidden = edit;
    cardFind("[data-text]").textContent = note.text;
    body.value = note.text;
    card.hidden = false;
    placeCard();
    (edit ? body : title).focus({preventScroll:true});
  }

  code.addEventListener("scroll", placeCard, {passive:true});
  window.addEventListener("resize", placeCard);
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(placeCard).observe(card);
  launch.onclick = () => showList(status.textContent);
  find("[data-close]").onclick = () => dialog.close();
  all.onchange = () => showList();
  cardFind("[data-dismiss]").onclick = closeCard;
  cardFind("[data-edit]").onclick = () => openEditor(currentNote, true, true);
  cardFind("[data-cancel]").onclick = () => editing ? openEditor(editing, true) : closeCard();
  card.addEventListener("keydown", event => { if (event.key === "Escape") closeCard(); });
  body.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    editor.requestSubmit();
  });
  editor.onsubmit = event => {
    event.preventDefault();
    const value = body.value.trim();
    if (!value) {
      cardStatus.textContent = "请输入批注内容。";
      return;
    }
    const {path, start, end} = currentNote;
    const next = notes.filter(note => noteKey(note) !== noteKey(currentNote));
    next.push({path, start, end, text: value});
    if (persist(next)) closeCard();
  };
  cardFind("[data-delete]").onclick = () => {
    if (confirm("删除这条批注？") && persist(notes.filter(note => note !== editing))) closeCard();
  };
  find("[data-export]").onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({version: 1, notes}, null, 2)], {type:"application/json"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = "particlegs-notes.json";
    link.hidden = true;
    dialog.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  find("[data-import]").onclick = () => file.click();
  file.onchange = async () => {
    const selected = file.files[0];
    if (!selected) return;
    try {
      const incoming = validate(JSON.parse(await selected.text()));
      const merged = new Map(notes.map(note => [noteKey(note), note]));
      for (const note of incoming) if (!merged.has(noteKey(note))) merged.set(noteKey(note), note);
      if (persist([...merged.values()])) showList("导入完成。同一文件的相同起始行保留已有批注。");
    } catch {
      status.textContent = "无法导入，请选择阅读器导出的有效 JSON 文件。";
    } finally {
      file.value = "";
    }
  };

  const dragButton = add(document.querySelector(".sourcebar"), "button", "拖选行", "utility");
  dragButton.type = "button";
  dragButton.setAttribute("aria-pressed", "false");
  let anchor = null;
  let endpoint = null;

  function stopDrag() {
    anchor = endpoint = null;
    code.classList.remove("personal-range-mode");
    dragButton.setAttribute("aria-pressed", "false");
    dragButton.textContent = "拖选行";
    code.querySelectorAll(".personal-range-selected").forEach(row => row.classList.remove("personal-range-selected"));
  }

  dragButton.onclick = () => {
    if (code.classList.contains("personal-range-mode")) {
      stopDrag();
      return;
    }
    code.classList.add("personal-range-mode");
    dragButton.setAttribute("aria-pressed", "true");
    dragButton.textContent = "取消拖选";
  };

  function lineAt(event) {
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest("#code .row");
    return row ? Number(row.dataset.line) : null;
  }

  code.addEventListener("pointerdown", event => {
    if (!code.classList.contains("personal-range-mode") || event.button !== 0) return;
    const line = lineAt(event);
    if (!line) return;
    event.preventDefault();
    anchor = endpoint = line;
    rows[line - 1].classList.add("personal-range-selected");
    code.setPointerCapture(event.pointerId);
  });
  code.addEventListener("pointermove", event => {
    if (anchor === null) return;
    endpoint = lineAt(event) ?? endpoint;
    const first = Math.min(anchor, endpoint);
    const last = Math.max(anchor, endpoint);
    rows.forEach((row, index) => row.classList.toggle("personal-range-selected", index + 1 >= first && index + 1 <= last));
  });
  code.addEventListener("pointerup", event => {
    if (anchor === null) return;
    const lastLine = lineAt(event) ?? endpoint;
    const start = Math.min(anchor, lastLine);
    const end = Math.max(anchor, lastLine);
    stopDrag();
    const path = activeFile.path;
    const saved = notes.find(note => note.path === path && note.start === start);
    openEditor(saved || {path, start, end, text: ""}, Boolean(saved));
  });
  code.addEventListener("pointercancel", stopDrag);

  launch.title = "行号旁点＋写单行批注，点「拖选行」写多行批注";
  new MutationObserver(markRows).observe(code, {childList:true});
  if (!published) jumpToSource(previewPath, 1);
  markRows();
})();
