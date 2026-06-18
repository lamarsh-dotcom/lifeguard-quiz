(() => {
  const bank = window.QUESTION_BANK;
  const app = document.querySelector("#app");
  const choiceLabels = ["①", "②", "③", "④"];
  const storageKey = "lifeguardQuizState.v1";

  if (!bank || !Array.isArray(bank.questions)) {
    app.innerHTML = '<div class="content"><div class="empty-state"><strong>문제 데이터를 불러오지 못했습니다.</strong></div></div>';
    return;
  }

  const questions = bank.questions;
  const questionById = new Map(questions.map((question) => [question.id, question]));
  const questionsByPart = new Map(
    bank.parts.map((part) => [part.id, questions.filter((question) => question.partId === part.id)])
  );

  let store = loadStore();
  let currentQuiz = null;
  const ui = {
    screen: "home",
    tab: "parts",
    selectedPartIds: bank.parts.map((part) => part.id)
  };

  function loadStore() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
      return {
        wrongIds: Array.isArray(saved.wrongIds) ? saved.wrongIds : [],
        stats: saved.stats && typeof saved.stats === "object" ? saved.stats : {},
        resumeQuiz: normalizeResumeQuiz(saved.resumeQuiz),
        resumeByPart: normalizeResumeByPart(saved.resumeByPart)
      };
    } catch {
      return { wrongIds: [], stats: {}, resumeQuiz: null, resumeByPart: {} };
    }
  }

  function saveStore() {
    localStorage.setItem(storageKey, JSON.stringify(store));
  }

  function normalizeResumeQuiz(savedQuiz) {
    if (!savedQuiz || !Array.isArray(savedQuiz.questionIds)) return null;

    const quizQuestions = savedQuiz.questionIds.map((id) => questionById.get(id));
    if (!quizQuestions.length || quizQuestions.some((question) => !question)) return null;

    const index = Number.isInteger(savedQuiz.index) ? savedQuiz.index : 0;
    if (index < 0 || index >= quizQuestions.length) return null;

    return {
      title: typeof savedQuiz.title === "string" ? savedQuiz.title : "이어 풀기",
      mode: typeof savedQuiz.mode === "string" ? savedQuiz.mode : "resume",
      partId: typeof savedQuiz.partId === "string" ? savedQuiz.partId : inferResumePartId(savedQuiz, quizQuestions),
      questionIds: savedQuiz.questionIds,
      index,
      selectedIndex: Number.isInteger(savedQuiz.selectedIndex) ? savedQuiz.selectedIndex : null,
      checked: Boolean(savedQuiz.checked),
      answers: Array.isArray(savedQuiz.answers) ? savedQuiz.answers : [],
      sessionWrongIds: Array.isArray(savedQuiz.sessionWrongIds) ? savedQuiz.sessionWrongIds : [],
      savedAt: typeof savedQuiz.savedAt === "string" ? savedQuiz.savedAt : null
    };
  }

  function inferResumePartId(savedQuiz, quizQuestions) {
    if (!["part", "part-random"].includes(savedQuiz.mode)) return null;
    const partId = quizQuestions[0]?.partId;
    return partId && quizQuestions.every((question) => question.partId === partId) ? partId : null;
  }

  function normalizeResumeByPart(savedByPart) {
    const normalized = {};
    if (!savedByPart || typeof savedByPart !== "object") return normalized;

    for (const part of bank.parts) {
      const savedQuiz = normalizeResumeQuiz(savedByPart[part.id]);
      if (savedQuiz && savedQuiz.partId === part.id) {
        normalized[part.id] = savedQuiz;
      }
    }

    return normalized;
  }

  function serializeCurrentQuiz() {
    if (!currentQuiz || ui.screen !== "quiz") return null;
    return {
      title: currentQuiz.title,
      mode: currentQuiz.mode,
      partId: currentQuiz.partId || null,
      questionIds: currentQuiz.questions.map((question) => question.id),
      index: currentQuiz.index,
      selectedIndex: currentQuiz.selectedIndex,
      checked: currentQuiz.checked,
      answers: currentQuiz.answers,
      sessionWrongIds: currentQuiz.sessionWrongIds,
      savedAt: new Date().toISOString()
    };
  }

  function saveCurrentQuiz() {
    const savedQuiz = serializeCurrentQuiz();
    if (!savedQuiz) return;
    if (savedQuiz.partId) {
      store.resumeByPart = store.resumeByPart || {};
      store.resumeByPart[savedQuiz.partId] = savedQuiz;
    } else {
      store.resumeQuiz = savedQuiz;
    }
    saveStore();
  }

  function saveCurrentQuizIfNeeded() {
    if (ui.screen === "quiz") {
      saveCurrentQuiz();
    }
  }

  function clearResumeQuiz() {
    if (currentQuiz?.partId && store.resumeByPart?.[currentQuiz.partId]) {
      delete store.resumeByPart[currentQuiz.partId];
    } else {
      store.resumeQuiz = null;
    }
    saveStore();
  }

  function restoreResumeQuiz(savedResume) {
    const savedQuiz = normalizeResumeQuiz(savedResume || store.resumeQuiz);
    if (!savedQuiz) {
      clearResumeQuiz();
      renderHome();
      return;
    }

    currentQuiz = {
      title: savedQuiz.title,
      mode: savedQuiz.mode,
      partId: savedQuiz.partId,
      questions: savedQuiz.questionIds.map((id) => questionById.get(id)),
      index: savedQuiz.index,
      selectedIndex: savedQuiz.selectedIndex,
      checked: savedQuiz.checked,
      answers: savedQuiz.answers,
      sessionWrongIds: savedQuiz.sessionWrongIds
    };
    store.resumeQuiz = savedQuiz;
    ui.screen = "quiz";
    render();
    scrollToTop();
  }

  function getPartResume(partId) {
    const savedByPart = normalizeResumeQuiz(store.resumeByPart?.[partId]);
    if (savedByPart && savedByPart.partId === partId) return savedByPart;

    const legacyResume = normalizeResumeQuiz(store.resumeQuiz);
    if (legacyResume && legacyResume.partId === partId) return legacyResume;

    return null;
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function clampPercent(value) {
    return Math.max(0, Math.min(100, value));
  }

  function shuffle(values) {
    const copy = [...values];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
    }
    return copy;
  }

  function sample(values, count) {
    return shuffle(values).slice(0, Math.min(count, values.length));
  }

  function balancedSample(partIds, totalCount) {
    const selected = partIds
      .map((partId) => ({ partId, questions: shuffle(questionsByPart.get(partId) || []) }))
      .filter((bucket) => bucket.questions.length > 0);

    if (!selected.length) return [];

    const base = Math.floor(totalCount / selected.length);
    let remainder = totalCount % selected.length;
    const order = shuffle(selected.map((_, index) => index));
    const targets = new Array(selected.length).fill(base);

    for (const index of order) {
      if (remainder <= 0) break;
      targets[index] += 1;
      remainder -= 1;
    }

    const picked = [];
    const remaining = [];

    selected.forEach((bucket, index) => {
      picked.push(...bucket.questions.slice(0, targets[index]));
      remaining.push(...bucket.questions.slice(targets[index]));
    });

    if (picked.length < totalCount) {
      picked.push(...shuffle(remaining).slice(0, totalCount - picked.length));
    }

    return shuffle(picked).slice(0, totalCount);
  }

  function getTotals() {
    return Object.values(store.stats).reduce(
      (totals, stat) => {
        totals.attempts += stat.attempts || 0;
        totals.correct += stat.correct || 0;
        totals.wrong += stat.wrong || 0;
        return totals;
      },
      { attempts: 0, correct: 0, wrong: 0 }
    );
  }

  function getPartStats(partId) {
    const partQuestions = questionsByPart.get(partId) || [];
    const attemptedQuestions = partQuestions.filter((question) => (store.stats[question.id]?.attempts || 0) > 0).length;
    const attempts = partQuestions.reduce((total, question) => total + (store.stats[question.id]?.attempts || 0), 0);
    const correct = partQuestions.reduce((total, question) => total + (store.stats[question.id]?.correct || 0), 0);
    return { attemptedQuestions, attempts, correct };
  }

  function getWrongQuestions() {
    return store.wrongIds
      .map((id) => questionById.get(id))
      .filter(Boolean)
      .sort((a, b) => a.number - b.number);
  }

  function addWrongId(id) {
    if (!store.wrongIds.includes(id)) {
      store.wrongIds.push(id);
    }
  }

  function removeWrongId(id) {
    store.wrongIds = store.wrongIds.filter((wrongId) => wrongId !== id);
    saveStore();
  }

  function recordAnswer(question, selectedIndex, isCorrect) {
    const stat = store.stats[question.id] || { attempts: 0, correct: 0, wrong: 0 };
    stat.attempts += 1;
    if (isCorrect) {
      stat.correct += 1;
    } else {
      stat.wrong += 1;
      addWrongId(question.id);
      if (!currentQuiz.sessionWrongIds.includes(question.id)) {
        currentQuiz.sessionWrongIds.push(question.id);
      }
    }
    stat.lastSelectedIndex = selectedIndex;
    stat.lastAnsweredAt = new Date().toISOString();
    store.stats[question.id] = stat;
    saveStore();
  }

  function startQuiz({ title, mode, partId = null, questions: quizQuestions }) {
    if (!quizQuestions.length) {
      window.alert("풀 문제가 없습니다.");
      return;
    }

    currentQuiz = {
      title,
      mode,
      partId,
      questions: quizQuestions,
      index: 0,
      selectedIndex: null,
      checked: false,
      answers: [],
      sessionWrongIds: []
    };
    ui.screen = "quiz";
    saveCurrentQuiz();
    render();
    scrollToTop();
  }

  function scrollToTop() {
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  }

  function render() {
    if (ui.screen === "quiz") {
      renderQuiz();
    } else if (ui.screen === "result") {
      renderResult();
    } else {
      renderHome();
    }
  }

  function renderHome() {
    const totals = getTotals();
    const accuracy = totals.attempts ? Math.round((totals.correct / totals.attempts) * 100) : 0;

    app.innerHTML = `
      <header class="topbar">
        <div class="topbar-row">
          <div>
            <h1 class="app-title">수상구조사 필기 퀴즈</h1>
            <p class="app-subtitle">${escapeHtml(bank.total)}문제 · ${escapeHtml(bank.parts.length)}개 파트 · 해설 포함</p>
          </div>
          <span class="mini-badge">오답 ${escapeHtml(store.wrongIds.length)}</span>
        </div>
      </header>

      <section class="content">
        <div class="summary-grid" aria-label="학습 현황">
          <div class="metric-card">
            <span class="metric-value">${escapeHtml(totals.attempts)}</span>
            <span class="metric-label">풀이 수</span>
          </div>
          <div class="metric-card">
            <span class="metric-value">${escapeHtml(accuracy)}%</span>
            <span class="metric-label">정답률</span>
          </div>
          <div class="metric-card">
            <span class="metric-value">${escapeHtml(store.wrongIds.length)}</span>
            <span class="metric-label">오답노트</span>
          </div>
        </div>

        <nav class="tabs" aria-label="퀴즈 메뉴">
          ${renderTabButton("parts", "파트별")}
          ${renderTabButton("mixed", "혼합 20")}
          ${renderTabButton("wrong", "오답노트")}
        </nav>

        ${renderActivePanel()}
      </section>
    `;
  }

  function renderResumeCard() {
    const savedQuiz = normalizeResumeQuiz(store.resumeQuiz);
    if (!savedQuiz) return "";

    const currentNumber = savedQuiz.index + 1;
    const total = savedQuiz.questionIds.length;
    const answered = savedQuiz.answers.filter(Boolean).length;

    return `
      <section class="resume-card" aria-label="진행 중인 풀이">
        <div>
          <p class="resume-label">진행 중</p>
          <h2 class="resume-title">${escapeHtml(savedQuiz.title)}</h2>
          <p class="resume-meta">${escapeHtml(currentNumber)} / ${escapeHtml(total)}번 진행 · 채점 ${escapeHtml(answered)}문제</p>
        </div>
        <div class="resume-actions">
          <button class="button primary full" type="button" data-action="resume-quiz">이어 풀기</button>
          <button class="button secondary full" type="button" data-action="discard-resume">처음부터</button>
        </div>
      </section>
    `;
  }

  function renderTabButton(tab, label) {
    return `
      <button class="tab-button" type="button" data-action="switch-tab" data-tab="${tab}" aria-selected="${ui.tab === tab}">
        ${escapeHtml(label)}
      </button>
    `;
  }

  function renderActivePanel() {
    if (ui.tab === "mixed") return renderMixedPanel();
    if (ui.tab === "wrong") return renderWrongPanel();
    return renderPartsPanel();
  }

  function renderPartsPanel() {
    return `
      <section class="panel" aria-labelledby="parts-title">
        <div class="section-head">
          <div>
            <h2 class="section-title" id="parts-title">파트별 문제</h2>
            <p class="section-note">전체 풀이 또는 랜덤 20문제</p>
          </div>
        </div>
        <div class="part-list">
          ${bank.parts.map(renderPartCard).join("")}
        </div>
      </section>
    `;
  }

  function renderPartCard(part) {
    const stats = getPartStats(part.id);
    const accuracy = stats.attempts ? Math.round((stats.correct / stats.attempts) * 100) : 0;
    const resume = getPartResume(part.id);
    const resumeText = resume ? `${resume.index + 1}/${resume.questionIds.length} 진행 중` : "";

    return `
      <article class="part-card">
        <div class="part-main">
          <div>
            <h3 class="part-title">${escapeHtml(part.title)}</h3>
            <p class="part-meta">${escapeHtml(part.count)}문제 · 경험 ${escapeHtml(stats.attemptedQuestions)}문제 · 정답률 ${escapeHtml(accuracy)}%</p>
            ${resume ? `<p class="part-resume-meta">${escapeHtml(resumeText)}</p>` : ""}
          </div>
          <span class="part-number">PART ${String(part.number).padStart(2, "0")}</span>
        </div>
        <div class="part-actions ${resume ? "has-resume" : ""}">
          ${resume ? `<button class="button primary full" type="button" data-action="resume-part" data-part-id="${escapeHtml(part.id)}">이어 풀기</button>` : ""}
          <button class="button ${resume ? "secondary" : "primary"} full" type="button" data-action="start-part" data-part-id="${escapeHtml(part.id)}">${resume ? "처음부터" : "전체 풀기"}</button>
          <button class="button secondary full" type="button" data-action="start-part-random" data-part-id="${escapeHtml(part.id)}">랜덤 20</button>
        </div>
      </article>
    `;
  }

  function renderMixedPanel() {
    const selectedCount = ui.selectedPartIds.length;

    return `
      <section class="panel" aria-labelledby="mixed-title">
        <div class="section-head">
          <div>
            <h2 class="section-title" id="mixed-title">골고루 혼합</h2>
            <p class="section-note">${escapeHtml(selectedCount)}개 파트 선택됨</p>
          </div>
          <div class="inline-actions">
            <button class="button small" type="button" data-action="select-all-parts">전체</button>
            <button class="button small" type="button" data-action="clear-part-selection">해제</button>
          </div>
        </div>
        <div class="mixed-grid">
          ${bank.parts.map(renderPartCheckbox).join("")}
        </div>
        <div class="start-band">
          <button class="button primary full" type="button" data-action="start-mixed" ${selectedCount ? "" : "disabled"}>혼합 20문제 시작</button>
        </div>
      </section>
    `;
  }

  function renderPartCheckbox(part) {
    const checked = ui.selectedPartIds.includes(part.id);
    return `
      <label class="check-row">
        <input type="checkbox" data-part-toggle="${escapeHtml(part.id)}" ${checked ? "checked" : ""} />
        <span class="check-title">${escapeHtml(part.title)}</span>
        <span class="check-count">${escapeHtml(part.count)}문제</span>
      </label>
    `;
  }

  function renderWrongPanel() {
    const wrongQuestions = getWrongQuestions();

    if (!wrongQuestions.length) {
      return `
        <section class="panel" aria-labelledby="wrong-title">
          <h2 class="section-title" id="wrong-title">오답노트</h2>
          <div class="empty-state">
            <strong>저장된 오답이 없습니다.</strong>
            <p>틀린 문제는 자동으로 이곳에 모입니다.</p>
          </div>
        </section>
      `;
    }

    return `
      <section class="panel" aria-labelledby="wrong-title">
        <div class="section-head">
          <div>
            <h2 class="section-title" id="wrong-title">오답노트</h2>
            <p class="section-note">${escapeHtml(wrongQuestions.length)}문제 저장됨</p>
          </div>
          <button class="button small danger" type="button" data-action="clear-wrong">전체 삭제</button>
        </div>
        <div class="bottom-actions">
          <button class="button primary full" type="button" data-action="start-wrong">오답노트 풀기</button>
        </div>
        <div class="wrong-list" aria-label="오답 목록">
          ${wrongQuestions.map(renderWrongRow).join("")}
        </div>
      </section>
    `;
  }

  function renderWrongRow(question) {
    return `
      <article class="wrong-row">
        <div>
          <p class="wrong-title">${escapeHtml(question.number)}. ${escapeHtml(question.stem)}</p>
          <p class="wrong-meta">PART ${String(question.partNumber).padStart(2, "0")} · ${escapeHtml(question.partTitle)} · 정답 ${escapeHtml(question.answerLabel)}</p>
        </div>
        <div class="inline-actions">
          <button class="button small" type="button" data-action="start-single" data-id="${escapeHtml(question.id)}">풀기</button>
          <button class="button small danger" type="button" data-action="remove-wrong" data-id="${escapeHtml(question.id)}">삭제</button>
        </div>
      </article>
    `;
  }

  function renderQuiz() {
    if (!currentQuiz) {
      ui.screen = "home";
      renderHome();
      return;
    }

    const question = currentQuiz.questions[currentQuiz.index];
    const progress = clampPercent(((currentQuiz.index + 1) / currentQuiz.questions.length) * 100);
    const isLast = currentQuiz.index === currentQuiz.questions.length - 1;
    const selectedIndex = currentQuiz.selectedIndex;
    const isChecked = currentQuiz.checked;
    const isCorrect = selectedIndex === question.answerIndex;

    app.innerHTML = `
      <section class="quiz-shell">
        <header class="quiz-head">
          <div class="quiz-head-row">
            <h1 class="quiz-title">${escapeHtml(currentQuiz.title)}</h1>
            <span class="progress-text">${escapeHtml(currentQuiz.index + 1)} / ${escapeHtml(currentQuiz.questions.length)}</span>
          </div>
          <div class="progress-bar" aria-hidden="true">
            <span class="progress-fill" style="width: ${progress}%"></span>
          </div>
        </header>

        <div class="question-wrap">
          <div class="question-meta">
            <span class="chip">문제 ${escapeHtml(question.number)}</span>
            <span class="chip warn">PART ${String(question.partNumber).padStart(2, "0")} ${escapeHtml(question.partTitle)}</span>
          </div>
          <h2 class="question-title">${escapeHtml(question.stem)}</h2>
          <div class="choice-list">
            ${question.choices.map((choice, index) => renderChoice(question, choice, index)).join("")}
          </div>
          ${isChecked ? renderExplanation(question, isCorrect) : ""}
        </div>

        <div class="quiz-actions">
          <button class="button secondary" type="button" data-action="quiz-home">나가기</button>
          <button class="button primary" type="button" data-action="${isChecked ? "next-question" : "check-answer"}" ${!isChecked && selectedIndex === null ? "disabled" : ""}>
            ${isChecked ? (isLast ? "결과 보기" : "다음 문제") : "정답 확인"}
          </button>
        </div>
      </section>
    `;
  }

  function renderChoice(question, choice, index) {
    let className = "choice-button";
    if (currentQuiz.checked) {
      if (index === question.answerIndex) className += " is-correct";
      if (index === currentQuiz.selectedIndex && index !== question.answerIndex) className += " is-wrong";
    } else if (index === currentQuiz.selectedIndex) {
      className += " is-selected";
    }

    return `
      <button class="${className}" type="button" data-action="select-answer" data-index="${index}" aria-pressed="${index === currentQuiz.selectedIndex}">
        <span class="choice-label">${choiceLabels[index]}</span>
        <span class="choice-text">${escapeHtml(choice)}</span>
      </button>
    `;
  }

  function renderExplanation(question, isCorrect) {
    const inWrongNote = store.wrongIds.includes(question.id);
    return `
      <section class="explanation ${isCorrect ? "" : "wrong"}" aria-live="polite">
        <p class="explanation-title">${isCorrect ? "정답입니다." : `오답입니다. 정답은 ${escapeHtml(question.answerLabel)}번입니다.`}</p>
        <p>${escapeHtml(question.explanation)}</p>
        ${
          inWrongNote
            ? `<div class="inline-actions" style="margin-top: 10px;"><button class="button small" type="button" data-action="remove-current-wrong">오답노트에서 제거</button></div>`
            : ""
        }
      </section>
    `;
  }

  function renderResult() {
    if (!currentQuiz) {
      ui.screen = "home";
      renderHome();
      return;
    }

    const total = currentQuiz.questions.length;
    const correct = currentQuiz.answers.filter((answer) => answer?.correct).length;
    const wrong = total - correct;
    const score = Math.round((correct / total) * 100);
    const sessionWrongQuestions = currentQuiz.sessionWrongIds.map((id) => questionById.get(id)).filter(Boolean);

    app.innerHTML = `
      <section class="result-screen">
        <article class="result-card">
          <p class="result-score">${escapeHtml(score)}점</p>
          <h1 class="result-title">${escapeHtml(currentQuiz.title)}</h1>
          <p class="result-detail">${escapeHtml(total)}문제 중 ${escapeHtml(correct)}문제 정답</p>

          <div class="result-grid">
            <div class="result-stat"><strong>${escapeHtml(total)}</strong><span>전체</span></div>
            <div class="result-stat"><strong>${escapeHtml(correct)}</strong><span>정답</span></div>
            <div class="result-stat"><strong>${escapeHtml(wrong)}</strong><span>오답</span></div>
          </div>

          <div class="result-actions">
            <button class="button primary" type="button" data-action="restart-quiz">같은 문제 다시 풀기</button>
            <button class="button secondary" type="button" data-action="retry-session-wrong" ${sessionWrongQuestions.length ? "" : "disabled"}>틀린 문제 다시 풀기</button>
            <button class="button" type="button" data-action="quiz-home">홈으로</button>
          </div>
        </article>
      </section>
    `;
  }

  function checkAnswer() {
    if (!currentQuiz || currentQuiz.checked || currentQuiz.selectedIndex === null) return;
    const question = currentQuiz.questions[currentQuiz.index];
    const isCorrect = currentQuiz.selectedIndex === question.answerIndex;
    currentQuiz.checked = true;
    currentQuiz.answers[currentQuiz.index] = {
      id: question.id,
      selectedIndex: currentQuiz.selectedIndex,
      correct: isCorrect
    };
    recordAnswer(question, currentQuiz.selectedIndex, isCorrect);
    saveCurrentQuiz();
    renderQuiz();
  }

  function goNext() {
    if (!currentQuiz || !currentQuiz.checked) return;
    if (currentQuiz.index >= currentQuiz.questions.length - 1) {
      ui.screen = "result";
      clearResumeQuiz();
      renderResult();
      scrollToTop();
      return;
    }
    currentQuiz.index += 1;
    currentQuiz.selectedIndex = null;
    currentQuiz.checked = false;
    saveCurrentQuiz();
    renderQuiz();
    scrollToTop();
  }

  app.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const trigger = event.target.closest("[data-action]");
    if (!trigger || trigger.disabled) return;

    const action = trigger.dataset.action;
    const partId = trigger.dataset.partId;
    const questionId = trigger.dataset.id;

    if (action === "switch-tab") {
      ui.tab = trigger.dataset.tab || "parts";
      renderHome();
      return;
    }

    if (action === "resume-quiz") {
      restoreResumeQuiz();
      return;
    }

    if (action === "resume-part" && partId) {
      restoreResumeQuiz(getPartResume(partId));
      return;
    }

    if (action === "discard-resume") {
      clearResumeQuiz();
      renderHome();
      return;
    }

    if (action === "start-part" && partId) {
      const part = bank.parts.find((item) => item.id === partId);
      startQuiz({
        title: `PART ${String(part.number).padStart(2, "0")} ${part.title}`,
        mode: "part",
        partId,
        questions: questionsByPart.get(partId) || []
      });
      return;
    }

    if (action === "start-part-random" && partId) {
      const part = bank.parts.find((item) => item.id === partId);
      startQuiz({
        title: `PART ${String(part.number).padStart(2, "0")} 랜덤 20`,
        mode: "part-random",
        partId,
        questions: sample(questionsByPart.get(partId) || [], 20)
      });
      return;
    }

    if (action === "select-all-parts") {
      ui.selectedPartIds = bank.parts.map((part) => part.id);
      renderHome();
      return;
    }

    if (action === "clear-part-selection") {
      ui.selectedPartIds = [];
      renderHome();
      return;
    }

    if (action === "start-mixed") {
      startQuiz({
        title: "혼합 20문제",
        mode: "mixed",
        questions: balancedSample(ui.selectedPartIds, 20)
      });
      return;
    }

    if (action === "start-wrong") {
      startQuiz({ title: "오답노트", mode: "wrong", questions: getWrongQuestions() });
      return;
    }

    if (action === "start-single" && questionId) {
      const question = questionById.get(questionId);
      if (question) startQuiz({ title: "오답 단문 풀이", mode: "single", questions: [question] });
      return;
    }

    if (action === "clear-wrong") {
      if (window.confirm("오답노트를 모두 비울까요?")) {
        store.wrongIds = [];
        saveStore();
        renderHome();
      }
      return;
    }

    if (action === "remove-wrong" && questionId) {
      removeWrongId(questionId);
      renderHome();
      return;
    }

    if (action === "quiz-home") {
      if (ui.screen === "quiz") {
        saveCurrentQuiz();
      } else {
        clearResumeQuiz();
      }
      currentQuiz = null;
      ui.screen = "home";
      renderHome();
      scrollToTop();
      return;
    }

    if (action === "select-answer") {
      if (!currentQuiz || currentQuiz.checked) return;
      currentQuiz.selectedIndex = Number(trigger.dataset.index);
      saveCurrentQuiz();
      renderQuiz();
      return;
    }

    if (action === "check-answer") {
      checkAnswer();
      return;
    }

    if (action === "next-question") {
      goNext();
      return;
    }

    if (action === "remove-current-wrong") {
      if (!currentQuiz) return;
      removeWrongId(currentQuiz.questions[currentQuiz.index].id);
      renderQuiz();
      return;
    }

    if (action === "restart-quiz" && currentQuiz) {
      startQuiz({ title: currentQuiz.title, mode: currentQuiz.mode, questions: [...currentQuiz.questions] });
      return;
    }

    if (action === "retry-session-wrong" && currentQuiz) {
      const retryQuestions = currentQuiz.sessionWrongIds.map((id) => questionById.get(id)).filter(Boolean);
      startQuiz({ title: "틀린 문제 다시 풀기", mode: "retry-wrong", questions: retryQuestions });
    }
  });

  app.addEventListener("change", (event) => {
    if (!(event.target instanceof HTMLInputElement)) return;
    const partId = event.target.dataset.partToggle;
    if (!partId) return;

    const selected = new Set(ui.selectedPartIds);
    if (event.target.checked) {
      selected.add(partId);
    } else {
      selected.delete(partId);
    }
    ui.selectedPartIds = [...selected];
    renderHome();
  });

  window.addEventListener("pagehide", saveCurrentQuizIfNeeded);
  window.addEventListener("beforeunload", saveCurrentQuizIfNeeded);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      saveCurrentQuizIfNeeded();
    }
  });

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  renderHome();
})();
