const byId = id => document.getElementById(id);
const letters = ["A", "B", "C", "D"];
const storageKey = "on-tap-htccd:v1";
const set80Key = "on-tap-htccd:bo-80";
const openedSet80 = new URLSearchParams(location.search).get("bo") === "80";
const chapterFilter = byId("chapter");
const sourceFilter = byId("source");
const content = byId("question-content");
const questionList = byId("navigator");
const replaceDialog = byId("replace-dialog");
const submitButton = byId("submit");

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function isFullSet80(filters) {
  return filters.source === "s80" && filters.chapter === "all" && !filters.legacy;
}

function matching({ chapter, source, reviewType, legacy }) {
  const pool = legacy ? previousQuestions : questions;
  return pool.filter(q => (chapter === "all" || String(q.chapter) === chapter) &&
    (!reviewType || q.type === reviewType) &&
    (source === "all" || (q.group || q.reference || "slides") === source));
}

function newAttempt() {
  return { version: 3, chapter: "all", source: "all", current: 0, answers: {}, submitted: false };
}

function loadAttempt() {
  const quiz = newAttempt();
  if (openedSet80) quiz.source = "s80";
  try {
    const saved = JSON.parse(localStorage.getItem(openedSet80 ? set80Key : storageKey));
    if (!saved) return quiz;
    const filters = { chapter: saved.chapter, source: saved.source ?? "all" };
    if (saved.legacy || (saved.version !== 3 && (saved.submitted || Object.keys(saved.answers ?? {}).length))) {
      filters.legacy = true;
    }
    if (isFullSet80(filters) !== openedSet80) return quiz;
    // Preserve the score of a completed quiz from before the two banks were combined.
    const oldType = saved.reviewType ?? saved.type;
    const wasFiltered = oldType === "L" || oldType === "T";
    if (saved.submitted === true && wasFiltered) filters.reviewType = oldType;
    const available = matching(filters);
    if (!available.length) return quiz;
    Object.assign(quiz, filters);
    for (const q of available) {
      const choice = saved.answers?.[q.id];
      if (Number.isInteger(choice) && choice >= 0 && choice < q.choices.length) {
        quiz.answers[q.id] = choice;
      }
    }
    if (Number.isInteger(saved.current)) {
      const previous = wasFiltered ? available.filter(q => q.type === oldType) : available;
      const index = Math.min(Math.max(0, saved.current), previous.length - 1);
      quiz.current = Math.max(0, available.indexOf(previous[index]));
    }
    quiz.submitted = saved.submitted === true;
    return quiz;
  } catch {
    return quiz;
  }
}

let attempt = loadAttempt();
let active = matching(attempt);
const slides = sources.find(source => source.id === "slides");

function save() {
  try {
    localStorage.setItem(isFullSet80(attempt) ? set80Key : storageKey, JSON.stringify(attempt));
  } catch {
    // Storage can be disabled in private browsing.
  }
}

function goTo(index) {
  attempt.current = index;
  save();
  render();
  const title = byId("question-title");
  title.focus({ preventScroll: true });
  const card = byId("question-card");
  if (card.getBoundingClientRect().top < 0 || title.getBoundingClientRect().bottom > innerHeight) {
    card.scrollIntoView({ block: "start" });
  }
}

function jumpTarget() {
  for (let offset = 1; offset <= active.length; offset++) {
    const index = (attempt.current + offset) % active.length;
    const q = active[index];
    const selected = attempt.answers[q.id];
    if (attempt.submitted ? selected !== undefined && selected !== q.answer : selected === undefined) return index;
  }
  return -1;
}

function renderProgress() {
  const answered = Object.keys(attempt.answers).length;
  const progress = byId("progress");
  const score = active.filter(q => attempt.answers[q.id] === q.answer).length;
  progress.max = active.length;
  progress.value = attempt.submitted ? score : answered;
  byId("progress-title").textContent = attempt.submitted ? "Xem lại bài" : "Tiến độ";
  const progressText = attempt.submitted
    ? `${score} đúng · ${answered - score} sai · ${active.length - answered} bỏ trống`
    : `${answered} / ${active.length} câu đã trả lời`;
  progress.setAttribute("aria-label", progressText);
  byId("progress-text").textContent = progressText;
  const jump = byId("jump");
  const target = jumpTarget();
  jump.hidden = target < 0 || target === attempt.current;
  jump.textContent = attempt.submitted ? "Đến câu sai tiếp theo →" : "Đến câu chưa làm →";
  jump.onclick = () => goTo(target);
  questionList.replaceChildren(...active.map((q, index) => {
    const choice = attempt.answers[q.id];
    const skipped = choice === undefined;
    const status = attempt.submitted ? (skipped ? "bỏ trống" : choice === q.answer ? "đúng" : "sai")
      : skipped ? "chưa trả lời" : "đã trả lời";
    const number = element("button", String(index + 1), "number");
    if (attempt.submitted) number.classList.add(skipped ? "skipped" : choice === q.answer ? "correct" : "incorrect");
    else if (!skipped) number.classList.add("answered");
    number.type = "button";
    number.setAttribute("aria-label", `Câu ${index + 1}, ${status}`);
    if (index === attempt.current) number.setAttribute("aria-current", "step");
    number.addEventListener("click", () => goTo(index));
    return number;
  }));
  const current = questionList.children[attempt.current];
  if (current.offsetTop < questionList.scrollTop ||
      current.offsetTop + current.offsetHeight > questionList.scrollTop + questionList.clientHeight) {
    questionList.scrollTop = current.offsetTop - questionList.clientHeight / 2;
  }
  submitButton.textContent = attempt.submitted ? "Làm lại bài này" : "Nộp bài";
  byId("submit-note").textContent = attempt.submitted
    ? "Chọn từng câu để xem lại lời giải."
    : "Bạn có thể nộp bất cứ lúc nào. Câu bỏ trống được 0 điểm.";
}

function sourceLink(label, url) {
  const link = element("a", label);
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function referenceLink(source, pages) {
  const name = source.id === "slides" ? "Bài giảng" : source.name;
  const label = pages ? `${name} · Trang PDF ${pages}` : name;
  const page = parseInt(pages, 10);
  const url = source.pdf && page ? `${source.pdf}#page=${page}` : source.pdf ?? source.url;
  return sourceLink(label, url);
}

function renderExplanation(q) {
  const explanation = element("section", null, "explanation");
  const selected = attempt.answers[q.id];
  let heading = "Bạn trả lời đúng";
  if (selected !== q.answer) {
    const skipped = selected === undefined;
    explanation.classList.add(skipped ? "skipped" : "mistake");
    heading = `${skipped ? "Câu bỏ trống · " : ""}Đáp án đúng là ${letters[q.answer]}`;
  }
  explanation.append(element("h4", heading), element("p", q.explanation));
  const references = element("div", null, "references");
  if (q.number) {
    const origin = q.hasPdfKey ? "Đáp án khớp với bảng trong PDF." :
      "Lời giải bổ sung. Bảng đáp án trong PDF thiếu câu này.";
    explanation.append(element("p", origin, "answer-origin"));
  }
  if (q.reference) {
    const source = sources.find(item => item.id === q.reference);
    references.append(referenceLink(source, q.sourcePages));
    if (q.number) references.append(sourceLink("Bảng đáp án · Trang PDF 11", source.pdf + "#page=11"));
  }
  if (q.pages) references.append(referenceLink(slides, q.pages));
  explanation.append(references);
  content.append(explanation);
}

function render() {
  const q = active[attempt.current];
  const pos = attempt.current + 1;
  const badge = byId("question-source");
  badge.textContent = q.number ? `Bộ 80 · Câu ${q.number}` : q.group === "extended" ? "Bài mở rộng" : "";
  badge.hidden = !badge.textContent;
  byId("feeder").hidden = !q.showCircuit;
  byId("question-topic").textContent = `Ch. ${q.chapter} · ${topics[q.chapter - 1]}`;
  const title = element("h3", `Câu ${pos}/${active.length}. ${q.prompt}`);
  title.id = "question-title";
  title.tabIndex = -1;
  const options = element("fieldset", null, "options");
  options.setAttribute("aria-labelledby", title.id);
  const selected = attempt.answers[q.id];
  q.choices.forEach((choice, index) => {
    const label = element("label", null, "option");
    const radio = element("input");
    radio.type = "radio";
    radio.name = "option";
    radio.value = String(index);
    radio.checked = selected === index;
    radio.disabled = attempt.submitted;
    radio.addEventListener("change", () => {
      attempt.answers[q.id] = index;
      save();
      renderProgress();
    });
    label.append(radio, element("span", letters[index], "option-letter"), element("span", choice));
    if (attempt.submitted && q.answer === index) {
      label.classList.add("correct");
      label.append(element("span", selected === index ? "Bạn chọn đúng" : "Đáp án đúng", "option-caption"));
    } else if (attempt.submitted && selected === index) {
      label.classList.add("incorrect");
      label.append(element("span", "Bạn đã chọn", "option-caption"));
    }
    options.append(label);
  });
  content.replaceChildren(title, options);
  const result = byId("result");
  result.hidden = !attempt.submitted;
  if (attempt.submitted) {
    const score = active.filter(item => attempt.answers[item.id] === item.answer).length;
    const percent = Math.round(100 * score / active.length);
    result.textContent = `Kết quả · ${score}/${active.length} câu đúng (${percent}%)`;
    renderExplanation(q);
  }
  byId("prev").disabled = pos === 1;
  byId("next").disabled = pos === active.length;
  renderProgress();
}

function selectedFilters() {
  return { chapter: chapterFilter.value, source: sourceFilter.value };
}

function updateFilterStatus() {
  const filters = selectedFilters();
  const count = matching(filters).length;
  const pending = Object.keys(filters).some(key => filters[key] !== attempt[key]);
  const fullSet = isFullSet80(attempt);
  const shortcut = byId("full-set");
  shortcut.textContent = fullSet ? "← Về ngân hàng câu hỏi" : "Luyện trọn bộ 80 câu →";
  shortcut.href = fullSet ? "?#luyen-tap" : "?bo=80#luyen-tap";
  let message = `Đang luyện ${active.length} câu.`;
  if (fullSet) message = "Đủ 80 câu theo thứ tự trong PDF. Mỗi câu có lời giải sau khi nộp bài.";
  if (attempt.submitted) message = `Đã nộp bài gồm ${active.length} câu.`;
  if (attempt.legacy) message += " Đây là bài đã lưu từ bản cũ. Chọn Tạo bài luyện để dùng ngân hàng mới.";
  if (pending) message = `${count} câu phù hợp. Bấm Tạo bài luyện để áp dụng.`;
  if (!count) message = "Chưa có câu phù hợp. Hãy đổi chủ đề hoặc nguồn.";
  byId("filter-status").textContent = message;
  byId("setup").querySelector("button").disabled = count === 0;
}

function resetFilters() {
  chapterFilter.value = attempt.chapter;
  sourceFilter.value = attempt.source;
  updateFilterStatus();
}

function start(filters) {
  const items = matching(filters);
  if (!items.length) return;
  active = items;
  attempt = { ...newAttempt(), ...filters };
  const url = new URL(location.href);
  if (isFullSet80(attempt)) url.searchParams.set("bo", "80");
  else url.searchParams.delete("bo");
  if (url.protocol !== "file:") history.replaceState(null, "", url);
  resetFilters();
  goTo(0);
}

function requestQuiz() {
  if (!attempt.submitted && Object.keys(attempt.answers).length) {
    replaceDialog.returnValue = "";
    replaceDialog.showModal();
  } else {
    start(selectedFilters());
  }
}

function sourceCard(source) {
  const card = element("article", null, "source");
  card.id = `source-${source.id}`;
  const heading = element("h3");
  heading.append(sourceLink(source.name + " ↗", source.pdf ?? source.url));
  card.append(element("p", source.type, "source-type"), heading, element("p", source.note, "description"));
  const count = matching({ ...newAttempt(), source: source.id }).length;
  if (count) {
    const name = source.id === "slides" ? "Chỉ từ bài giảng" : source.name;
    sourceFilter.add(new Option(`${name} · ${count} câu`, source.id));
    const train = element("button", `Luyện ${count} câu →`, "train");
    train.type = "button";
    train.addEventListener("click", () => {
      chapterFilter.value = "all";
      sourceFilter.value = source.id;
      requestQuiz();
    });
    card.append(train);
    if (source.id === "s80") {
      const extraCount = matching({ chapter: "all", source: "extended" }).length;
      sourceFilter.add(new Option(`Bài mở rộng từ bộ 80 · ${extraCount} câu`, "extended"));
      const extra = element("button", `Luyện ${extraCount} câu mở rộng →`, "train");
      extra.type = "button";
      extra.addEventListener("click", () => {
        chapterFilter.value = "all";
        sourceFilter.value = "extended";
        requestQuiz();
      });
      card.append(extra);
    }
  }
  return card;
}

topics.forEach((topic, index) => chapterFilter.add(new Option(`Chương ${index + 1} · ${topic}`, index + 1)));
byId("total-count").textContent = questions.length;
byId("sources").replaceChildren(...sources.map(sourceCard));
byId("setup").addEventListener("change", updateFilterStatus);
byId("setup").addEventListener("submit", event => {
  event.preventDefault();
  requestQuiz();
});
replaceDialog.addEventListener("close", () => {
  if (replaceDialog.returnValue === "replace") start(selectedFilters());
  else resetFilters();
});
byId("prev").addEventListener("click", () => goTo(attempt.current - 1));
byId("next").addEventListener("click", () => goTo(attempt.current + 1));
submitButton.addEventListener("click", () => {
  if (attempt.submitted) {
    resetFilters();
    start(selectedFilters());
  } else {
    attempt.submitted = true;
    resetFilters();
    goTo(0);
    byId("result").focus({ preventScroll: true });
    byId("question-card").scrollIntoView({ block: "start" });
  }
});
resetFilters();
byId("practice-grid").hidden = false;
render();
