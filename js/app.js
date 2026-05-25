// ===== StudyMate PTIT - Logic giao diện và xử lý dữ liệu =====

// Danh sách môn học và đường dẫn dữ liệu tương ứng
const SUBJECT_FILES = {
    mmt:   'data/mmt.json',
    tthcm: 'data/tthcm.json',
    trr2:  'data/trr2.json',
    attt:  'data/attt.json'
};

// Tiêu đề hiển thị môn học khi vào làm bài
const SUBJECT_TITLES = {
    mmt:   'Môn học: Mạng máy tính',
    tthcm: 'Môn học: Tư tưởng Hồ Chí Minh',
    trr2:  'Môn học: Toán rời rạc 2',
    attt:  'Môn học: An toàn thông tin'
};

// Bộ đệm câu hỏi đã tải về từ JSON (lazy-load)
const questionBank = {};

// Biến toàn cục theo dõi trạng thái bài làm
let currentSubject = 'mmt';
let currentQuestions = [];
let userAnswers = [];
let currentIdx = 0;

// ===== LƯU TRỮ LỊCH SỬ BÀI LÀM (localStorage) =====
const STORAGE_KEY = 'studymate_ptit_history_v1';
const MAX_HISTORY = 100; // Giới hạn số bản ghi tối đa để tránh phình localStorage

// Đọc toàn bộ lịch sử kết quả đã lưu
function loadHistory() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const data = JSON.parse(raw);
        return Array.isArray(data) ? data : [];
    } catch (e) {
        console.warn('Không thể đọc lịch sử từ localStorage:', e);
        return [];
    }
}

// Lưu một bản ghi kết quả mới vào lịch sử
function saveResultToHistory(record) {
    try {
        const history = loadHistory();
        history.unshift(record); // Bản mới nhất lên đầu
        // Giới hạn số lượng để không phình bộ nhớ
        const trimmed = history.slice(0, MAX_HISTORY);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch (e) {
        console.warn('Không thể lưu kết quả vào localStorage:', e);
        alert('Cảnh báo: Không thể lưu kết quả vào trình duyệt. Có thể bộ nhớ đã đầy hoặc trình duyệt chặn localStorage.');
    }
}

// Xóa toàn bộ lịch sử
function clearHistory() {
    if (!confirm('Bạn có chắc chắn muốn xóa toàn bộ lịch sử làm bài? Hành động này không thể hoàn tác.')) return;
    localStorage.removeItem(STORAGE_KEY);
    updateHomeStats();
    renderHistoryList();
    alert('Đã xóa toàn bộ lịch sử làm bài.');
}

// Tính toán thống kê tổng hợp từ lịch sử
function computeAggregateStats() {
    const history = loadHistory();
    if (history.length === 0) {
        return { subjectsCount: 0, totalQuestions: 0, avgAccuracy: 0, attempts: 0 };
    }

    const subjectsSet = new Set();
    let totalQuestions = 0;
    let totalCorrect = 0;

    history.forEach(r => {
        subjectsSet.add(r.subjectKey);
        totalQuestions += r.total || 0;
        totalCorrect  += r.correct || 0;
    });

    const avgAccuracy = totalQuestions > 0
        ? Math.round((totalCorrect / totalQuestions) * 100)
        : 0;

    return {
        subjectsCount: subjectsSet.size,
        totalQuestions,
        avgAccuracy,
        attempts: history.length
    };
}

// Cập nhật các số liệu thống kê hiển thị trên trang chủ
function updateHomeStats() {
    const stats = computeAggregateStats();
    const elSubjects = document.getElementById('stat-subjects');
    const elTotal    = document.getElementById('stat-total-questions');
    const elAcc      = document.getElementById('stat-accuracy');

    if (elSubjects) elSubjects.innerText = stats.subjectsCount;
    if (elTotal)    elTotal.innerText    = stats.totalQuestions;
    if (elAcc)      elAcc.innerText      = stats.avgAccuracy + '%';
}

// Định dạng thời gian thân thiện
function formatDateTime(ts) {
    const d = new Date(ts);
    const pad = n => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Hiển thị danh sách lịch sử lên trang History
function renderHistoryList() {
    const container = document.getElementById('history-list-container');
    const emptyMsg  = document.getElementById('history-empty');
    if (!container) return;

    const history = loadHistory();
    container.innerHTML = '';

    if (history.length === 0) {
        if (emptyMsg) emptyMsg.style.display = 'block';
        return;
    }
    if (emptyMsg) emptyMsg.style.display = 'none';

    history.forEach(r => {
        const scoreClass = parseFloat(r.score) < 5.0 ? 'low' : 'high';
        const card = document.createElement('div');
        card.className = 'history-card';
        card.innerHTML = `
            <div class="history-info">
                <h4>${SUBJECT_TITLES[r.subjectKey] || r.subjectKey}</h4>
                <p class="history-meta">
                    ${formatDateTime(r.timestamp)}
                    &nbsp;·&nbsp; ${r.correct}/${r.total} câu đúng
                    &nbsp;·&nbsp; <span class="text-success">${r.correct} đúng</span>
                    &nbsp;·&nbsp; <span class="text-danger">${r.wrong} sai</span>
                </p>
            </div>
            <div class="history-score-box ${scoreClass}">
                <div class="history-score">${r.score}</div>
                <div class="history-score-label">Điểm</div>
            </div>
            <button class="btn btn-outline" onclick="startQuiz('${r.subjectKey}')">Làm lại</button>
        `;
        container.appendChild(card);
    });
}

// Tải dữ liệu câu hỏi từ file JSON (chỉ tải lần đầu cho mỗi môn)
async function loadSubjectData(subjectKey) {
    if (questionBank[subjectKey]) return questionBank[subjectKey];

    const url = SUBJECT_FILES[subjectKey];
    if (!url) throw new Error(`Không tìm thấy file dữ liệu cho môn: ${subjectKey}`);

    const res = await fetch(url);
    if (!res.ok) throw new Error(`Lỗi tải ${url}: ${res.status}`);

    const data = await res.json();
    questionBank[subjectKey] = data;
    return data;
}

// Xử lý chuyển đổi qua lại giữa các view trang
function navigateTo(viewId) {
    // Tắt trạng thái hiển thị của tất cả các khối view
    document.querySelectorAll('.view-section').forEach(view => {
        view.classList.remove('active-view');
    });
    // Tắt trạng thái active trên các link điều hướng nav
    document.querySelectorAll('.nav-links a').forEach(link => {
        link.classList.remove('active-nav');
    });

    // Kích hoạt hiển thị cho view được chỉ định
    const targetView = document.getElementById(`view-${viewId}`);
    if (targetView) targetView.classList.add('active-view');

    const targetNav = document.getElementById(`nav-${viewId}`);
    if (targetNav) targetNav.classList.add('active-nav');

    // Khi mở các trang phụ thuộc dữ liệu lịch sử, làm mới giao diện tương ứng
    if (viewId === 'history') renderHistoryList();
    if (viewId === 'home')    updateHomeStats();
}

// Bắt đầu tải dữ liệu bài thi trắc nghiệm câu hỏi
async function startQuiz(subjectKey) {
    try {
        const data = await loadSubjectData(subjectKey);

        currentSubject = subjectKey;
        currentQuestions = data || [];

        if (currentQuestions.length === 0) {
            alert('Môn học này chưa có câu hỏi.');
            return;
        }

        userAnswers = new Array(currentQuestions.length).fill(null);
        currentIdx = 0;

        // Thiết lập thông tin tiêu đề hiển thị môn học
        document.getElementById('quiz-subject-title').innerText =
            SUBJECT_TITLES[subjectKey] || 'Môn học';

        // Chuyển màn hình giao diện sang khu vực làm bài quiz
        navigateTo('quiz');

        // Tạo bảng tiến độ các ô vuông câu hỏi bên tay phải
        renderPalette();
        // Kết xuất nội dung câu hỏi đầu tiên
        renderQuestion();
    } catch (err) {
        console.error(err);
        alert('Không thể tải dữ liệu môn học. Vui lòng kiểm tra lại file JSON.\n' + err.message);
    }
}

// Xuất bảng danh sách ô vuông trạng thái làm câu hỏi
function renderPalette() {
    const grid = document.getElementById('palette-buttons-grid');
    grid.innerHTML = '';

    currentQuestions.forEach((q, i) => {
        const btn = document.createElement('button');
        btn.className = 'palette-btn';
        btn.innerText = i + 1;
        btn.id = `palette-b-${i}`;

        if (i === currentIdx) btn.classList.add('active');
        if (userAnswers[i] !== null) btn.classList.add('answered');

        btn.onclick = () => jumpToQuestion(i);
        grid.appendChild(btn);
    });
}

// Xuất câu hỏi hiện tại theo chỉ mục index ra màn hình chính
function renderQuestion() {
    const qBox = document.getElementById('question-box');
    const q = currentQuestions[currentIdx];

    let optionsHtml = '';
    q.options.forEach((opt, i) => {
        const prefix = String.fromCharCode(65 + i); // Chuyển đổi thành ký tự A, B, C, D
        const isSelected = userAnswers[currentIdx] === i ? 'selected' : '';
        optionsHtml += `
            <div class="option-item ${isSelected}" onclick="selectOption(${i})">
                <div class="option-prefix">${prefix}</div>
                <div>${opt}</div>
            </div>
        `;
    });

    qBox.innerHTML = `
        <div class="question-text">Câu ${currentIdx + 1}: ${q.question}</div>
        <div class="options-list">${optionsHtml}</div>
    `;

    // Trạng thái vô hiệu hóa các nút trước/sau nếu chạm biên mảng
    document.getElementById('btn-prev').disabled = currentIdx === 0;
    document.getElementById('btn-next').disabled = currentIdx === currentQuestions.length - 1;

    // Điều chỉnh lớp hoạt động active trên bảng ô vuông điều hướng nhanh
    document.querySelectorAll('.palette-btn').forEach(btn => btn.classList.remove('active'));
    const activePaletteBtn = document.getElementById(`palette-b-${currentIdx}`);
    if (activePaletteBtn) activePaletteBtn.classList.add('active');
}

// Xử lý sự kiện click lựa chọn đáp án câu hỏi
function selectOption(optIdx) {
    userAnswers[currentIdx] = optIdx;

    // Đánh dấu đã trả lời lên bảng ô số điều hướng nhanh
    const activePaletteBtn = document.getElementById(`palette-b-${currentIdx}`);
    if (activePaletteBtn) activePaletteBtn.classList.add('answered');

    // Vẽ lại nội dung câu hỏi để cập nhật hiệu ứng class CSS selected
    renderQuestion();
}

// Chuyển dịch lên trước hoặc lùi về sau 1 câu hỏi
function changeQuestion(direction) {
    const targetIdx = currentIdx + direction;
    if (targetIdx >= 0 && targetIdx < currentQuestions.length) {
        currentIdx = targetIdx;
        renderQuestion();
    }
}

// Nhảy cóc trực tiếp đến câu hỏi bất kỳ khi click ô số
function jumpToQuestion(targetIndex) {
    currentIdx = targetIndex;
    renderQuestion();
}

// Xử lý nộp bài và thu thập tổng hợp điểm số cụ thể
function submitQuiz(forceSubmit = false) {
    if (!forceSubmit) {
        // Kiểm tra xem người học có bỏ sót câu hỏi nào chưa tích chọn hay không
        const unansweredCount = userAnswers.filter(ans => ans === null).length;
        let confirmMsg = "Bạn có chắc chắn muốn nộp bài thi hay không?";
        if (unansweredCount > 0) {
            confirmMsg = `Bạn còn ${unansweredCount} câu hỏi chưa hoàn thành. Bạn vẫn muốn nộp bài thi?`;
        }
        if (!confirm(confirmMsg)) return;
    }

    // Tính toán tổng số kết quả đúng / sai
    let correctCount = 0;
    currentQuestions.forEach((q, i) => {
        if (userAnswers[i] === q.correct) {
            correctCount++;
        }
    });

    let wrongCount = currentQuestions.length - correctCount;
    let finalScore = ((correctCount / currentQuestions.length) * 10).toFixed(1);

    // Cập nhật dữ liệu phân phối điểm số lên màn hình hiển thị Kết quả
    const scoreDisp = document.getElementById('score-display');
    scoreDisp.innerText = finalScore;
    if (parseFloat(finalScore) < 5.0) {
        scoreDisp.classList.add('low-score');
        document.getElementById('result-status-text').innerText = "Cần cố gắng thêm ở lần sau!";
    } else {
        scoreDisp.classList.remove('low-score');
        document.getElementById('result-status-text').innerText = "Kết quả rất tốt, phát huy nhé!";
    }

    document.getElementById('stat-correct').innerText = correctCount;
    document.getElementById('stat-wrong').innerText = wrongCount;
    // Tiến hành xây dựng giao diện đánh giá chi tiết đáp án câu hỏi
    renderReviewSection();

    // Lưu kết quả vào localStorage để theo dõi lịch sử lâu dài
    saveResultToHistory({
        id: Date.now() + '_' + Math.random().toString(36).slice(2, 8),
        timestamp: Date.now(),
        subjectKey: currentSubject,
        subjectTitle: SUBJECT_TITLES[currentSubject] || currentSubject,
        total: currentQuestions.length,
        correct: correctCount,
        wrong: wrongCount,
        score: finalScore
    });

    // Cập nhật lại bộ số liệu thống kê trên trang chủ
    updateHomeStats();

    // Đổi màn hình ứng dụng hiển thị sang tab Kết quả
    navigateTo('results');
}

// Kết xuất danh sách câu hỏi kiểm tra lại sau khi nộp bài xong
function renderReviewSection() {
    const reviewContainer = document.getElementById('review-questions-container');
    reviewContainer.innerHTML = '';

    currentQuestions.forEach((q, i) => {
        const isCorrect = userAnswers[i] === q.correct;
        const cardClass = isCorrect ? 'correct' : 'wrong';
        const statusSymbol = isCorrect ? '✅' : '❌';

        const userAnsText = userAnswers[i] !== null ? q.options[userAnswers[i]] : "Chưa đưa ra đáp án";
        const correctAnsText = q.options[q.correct];

        const div = document.createElement('div');
        div.className = `review-card ${cardClass}`;
        div.innerHTML = `
            <h4>${statusSymbol} Câu hỏi ${i + 1}: ${q.question}</h4>
            <p style="margin-top: 8px; font-size: 15px;">
                - Đáp án của bạn: <strong class="${isCorrect ? 'text-success' : 'text-danger'}">${userAnsText}</strong><br>
                - Đáp án chính xác: <strong class="text-success">${correctAnsText}</strong>
            </p>
            <div class="explanation-box">
                <strong>Giải thích lý thuyết:</strong> ${q.explanation}
            </div>
        `;
        reviewContainer.appendChild(div);
    });
}

// Khởi động quy trình làm lại chính bộ đề hiện hành
function retryQuiz() {
    startQuiz(currentSubject);
}

// Điều khiển tắt/mở các thanh chứa thông tin trợ giúp (Accordion)
function toggleAccordion(element) {
    const item = element.parentElement;
    item.classList.toggle('open');
}

// Khởi tạo dữ liệu hiển thị ban đầu khi trang được nạp xong
document.addEventListener('DOMContentLoaded', () => {
    updateHomeStats();
    renderHistoryList();
});
