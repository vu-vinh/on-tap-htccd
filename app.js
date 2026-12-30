const byId = id => document.getElementById(id);
const letters = ["A", "B", "C", "D"];
const storageKey = "on-tap-htccd:v1";
const chapterFilter = byId("chapter");
const typeFilter = byId("type");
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

function matching({ chapter, type, source }) {
  return questions.filter(q => (chapter === "all" || String(q.chapter) === chapter) &&
    (type === "all" || q.type === type) &&
    (source === "all" || (q.reference || "slides") === source));
}

function newAttempt() {
  return { chapter: "all", type: "all", source: "all", current: 0, answers: {}, submitted: false };
}

function loadAttempt() {
  const quiz = newAttempt();
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!saved) return quiz;
    const filters = { chapter: saved.chapter, type: saved.type, source: saved.source ?? "all" };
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
      quiz.current = Math.min(Math.max(0, saved.current), available.length - 1);
    }
    quiz.submitted = saved.submitted === true &&
      Object.keys(quiz.answers).length === available.length;
    return quiz;
  } catch {
    return newAttempt();
  }
}

let attempt = loadAttempt();
let active = matching(attempt);
let slideUrl;

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(attempt));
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
    if (attempt.submitted ? selected !== q.answer : selected === undefined) return index;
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
    ? `${score} đúng · ${active.length - score} sai`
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
    const status = attempt.submitted ? (choice === q.answer ? "đúng" : "sai")
      : choice === undefined ? "chưa trả lời" : "đã trả lời";
    const number = element("button", String(index + 1), "number");
    if (choice !== undefined) number.classList.add("answered");
    if (attempt.submitted) number.classList.add(choice === q.answer ? "correct" : "incorrect");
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
  submitButton.disabled = !attempt.submitted && answered < active.length;
  byId("submit-note").textContent = attempt.submitted
    ? "Chọn từng câu để xem lại lời giải."
    : answered < active.length ? "Trả lời đủ số câu để mở nút nộp bài." : "Bài luyện đã sẵn sàng để nộp.";
}

function sourceLink(label, url) {
  const link = element("a", label);
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function renderExplanation(q) {
  const explanation = element("section", null, "explanation");
  const correct = attempt.answers[q.id] === q.answer;
  if (!correct) explanation.classList.add("mistake");
  explanation.append(element("h4", correct ? "Bạn trả lời đúng" : `Đáp án đúng là ${letters[q.answer]}`),
    element("p", q.explanation));
  const references = element("div", null, "references");
  const label = `Bài giảng · Trang PDF ${q.pages}`;
  if (slideUrl) {
    references.append(sourceLink(label, slideUrl + "#page=" + parseInt(q.pages, 10)));
  } else {
    const link = element("a", label);
    link.href = "#source-slides";
    references.append(link);
  }
  if (q.reference) {
    const source = sources.find(item => item.id === q.reference);
    const pageLabel = q.sourcePages ? ` · Trang PDF ${q.sourcePages}` : "";
    references.append(sourceLink(source.name + pageLabel, source.url));
  }
  explanation.append(references);
  content.append(explanation);
}

function render() {
  const q = active[attempt.current];
  const pos = attempt.current + 1;
  byId("question-type").textContent = q.type === "L" ? "Lý thuyết" : "Tính toán";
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
  return { chapter: chapterFilter.value, type: typeFilter.value, source: sourceFilter.value };
}

function updateFilterStatus() {
  const filters = selectedFilters();
  const count = matching(filters).length;
  const pending = Object.keys(filters).some(key => filters[key] !== attempt[key]);
  let message = `Đang luyện ${active.length} câu.`;
  if (attempt.submitted) message = `Đã nộp bài gồm ${active.length} câu.`;
  if (pending) message = `${count} câu phù hợp. Bấm Tạo bài luyện để áp dụng.`;
  if (!count) message = "Chưa có câu phù hợp. Hãy đổi dạng câu, chủ đề hoặc nguồn.";
  byId("filter-status").textContent = message;
  byId("setup").querySelector("button").disabled = count === 0;
}

function resetFilters() {
  chapterFilter.value = attempt.chapter;
  typeFilter.value = attempt.type;
  sourceFilter.value = attempt.source;
  updateFilterStatus();
}

function start(filters) {
  const items = matching(filters);
  if (!items.length) return;
  active = items;
  attempt = { ...newAttempt(), ...filters };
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

function attachSlides(card) {
  const file = element("input");
  file.type = "file";
  file.accept = "application/pdf";
  file.hidden = true;
  const choose = element("button", "Chọn PDF trên máy", "jump");
  choose.type = "button";
  const viewer = element("div");
  choose.addEventListener("click", () => file.click());
  file.addEventListener("change", () => {
    const pdf = file.files[0];
    if (!pdf || pdf.type !== "application/pdf") return;
    if (slideUrl) URL.revokeObjectURL(slideUrl);
    slideUrl = URL.createObjectURL(pdf);
    viewer.replaceChildren(sourceLink("Mở bài giảng ↗", slideUrl));
    choose.textContent = "Đổi tệp PDF";
    if (attempt.submitted) render();
  });
  card.append(file, choose, viewer, element("small", "Chọn Slide thầy Tuyên để mở đúng trang từ lời giải. Tệp chỉ dùng trong tab này."));
}

function sourceCard(source) {
  const card = element("article", null, "source");
  card.id = `source-${source.id}`;
  const heading = element("h3");
  heading.append(source.url ? sourceLink(source.name + " ↗", source.url) : source.name);
  card.append(element("p", source.type, "source-type"), heading, element("p", source.note, "description"));
  if (source.id === "slides") attachSlides(card);
  const count = matching({ ...newAttempt(), source: source.id }).length;
  if (count) {
    const name = source.id === "slides" ? "Chỉ từ bài giảng" : source.name;
    sourceFilter.add(new Option(name, source.id));
    const train = element("button", `Luyện ${count} câu →`, "train");
    train.type = "button";
    train.addEventListener("click", () => {
      chapterFilter.value = "all";
      typeFilter.value = "all";
      sourceFilter.value = source.id;
      requestQuiz();
    });
    card.append(train);
  }
  return card;
}

topics.forEach((topic, index) => chapterFilter.add(new Option(`Chương ${index + 1} · ${topic}`, index + 1)));
byId("total-count").textContent = questions.length;
byId("theory-count").textContent = questions.filter(q => q.type === "L").length;
byId("calc-count").textContent = questions.filter(q => q.type === "T").length;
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
  } else if (Object.keys(attempt.answers).length === active.length) {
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
