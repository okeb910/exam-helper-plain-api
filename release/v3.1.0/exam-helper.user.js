// ==UserScript==
// @name         在线答题助手（明文 API 配置版）
// @namespace    exam-helper/plain-api
// @version      3.1.0
// @description  在已授权的目标网站中拦截兼容题库接口，并按页面选项文字完成匹配
// @author       Exam Helper Contributors
// @match        *://*/*
// @run-at       document-end
// @grant        none
// @license      MIT
// ==/UserScript==

(function () {
    'use strict';

    // ============================================================
    // 配置区
    // ============================================================
    // 必填项：
    // 1. pageDomains  目标网站域名，不含协议和路径
    // 2. apiBaseUrl   题库 API 的来源地址，不含接口路径
    // 3. apiKeyword   题库接口 URL 中稳定存在的路径关键字
    //
    // 示例仅为占位符，请替换成你有权测试的网站和接口。
    // ============================================================

    const CONFIG = {
        pageDomains: ['your-target-site.com'],
        apiBaseUrl: 'https://your-api.example.com',
        apiKeyword: '/templateQuestion/questions/',

        // 主动获取题库时依次尝试的路径。
        // 如果只需要被动拦截，可以改成空数组 []。
        activePaths: [
            '/templateQuestion/questions/exam',
            '/templateQuestion/questions/simulated',
            '/templateQuestion/questions/test?num=100'
        ],

        // 目标网站保存登录令牌的 localStorage 键名。
        // 没有令牌或不需要主动获取时可设为空字符串。
        tokenStorageKey: 'token',

        // 页面 DOM 配置。目标网站不是 Vant 时通常需要修改这两项。
        optionSelector: '.van-cell.topic-item',
        optionTextSelector: '.van-cell__title span',

        nextButtonTexts: ['下一题'],
        submitButtonTexts: ['交卷', '提交'],
        autoSubmit: true,
        answerDelay: 200
    };

    // ============================================================
    // 状态与存储
    // ============================================================

    const STORAGE_KEY = '__examHelper_plainApi_questions_v3';
    let allQuestions = [];
    let isAnswering = false;
    let stopRequested = false;

    function isTargetPage() {
        const host = window.location.hostname;
        return CONFIG.pageDomains.some(function (domain) {
            const value = String(domain || '').trim().toLowerCase();
            return value && (host === value || host.endsWith('.' + value));
        });
    }

    if (!isTargetPage()) return;

    console.log('[答题助手] 已加载，目标网站：' + CONFIG.pageDomains.join(', '));

    function sleep(ms) {
        return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    function normalizedDelay() {
        const value = Number(CONFIG.answerDelay);
        return Number.isFinite(value) ? Math.max(50, value) : 200;
    }

    function cleanText(value) {
        return String(value || '').replace(/\s+/g, ' ').trim();
    }

    function stripOptionPrefix(value) {
        return cleanText(value).replace(/^[A-Z][、.．:\s]\s*/i, '').trim();
    }

    function questionKey(question) {
        if (!question || !Array.isArray(question.options)) return '';
        return question.options
            .map(function (option) { return stripOptionPrefix(option && option.text); })
            .filter(Boolean)
            .sort()
            .join('|');
    }

    function normalizeAnswers(question) {
        if (!question) return [];
        let raw = question.correctAnswer;

        if (raw === undefined || raw === null || raw === '') {
            raw = question.topicIsTrue;
        }

        if (Array.isArray(raw)) {
            return raw.map(function (item) { return cleanText(item); }).filter(Boolean);
        }

        if (typeof raw === 'string' || typeof raw === 'number') {
            return String(raw)
                .split(/[,，|、]/)
                .map(function (item) { return cleanText(item); })
                .filter(Boolean);
        }

        return [];
    }

    function normalizeQuestion(question) {
        if (!question || !Array.isArray(question.options)) return null;

        const options = question.options.map(function (option, index) {
            const text = option && option.text !== undefined
                ? cleanText(option.text)
                : cleanText(option);
            return {
                text: text,
                prefix: cleanText(option && (option.prefix || option.key || option.value)) ||
                    String.fromCharCode(65 + index)
            };
        }).filter(function (option) { return option.text; });

        if (options.length < 2) return null;

        return {
            id: question.id === undefined ? '' : question.id,
            title: cleanText(question.title || question.question || question.name),
            options: options,
            correctAnswer: normalizeAnswers(question)
        };
    }

    function isQuestionData(data) {
        const questions = data && data.data && data.data.questions;
        if (!Array.isArray(questions) || questions.length === 0) return false;

        const first = questions[0];
        return !!(
            first &&
            Array.isArray(first.options) &&
            (first.correctAnswer !== undefined || first.topicIsTrue !== undefined)
        );
    }

    function cacheQuestions() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(allQuestions));
        } catch (error) {
            console.log('[答题助手] 题库缓存失败：' + error.message);
        }
    }

    function restoreQuestions() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (!saved) return false;

            const questions = JSON.parse(saved);
            if (!Array.isArray(questions)) return false;

            mergeQuestions(questions, false);
            return allQuestions.length > 0;
        } catch (error) {
            return false;
        }
    }

    function mergeQuestions(questions, shouldCache) {
        // 每次响应单独去重，不与此前捕获的题库互相去重。
        // 不同接口或分类可能返回不同题库，即使选项集合相同也需要继续保留。
        const seen = new Set();
        let added = 0;

        for (let i = 0; i < questions.length; i++) {
            const normalized = normalizeQuestion(questions[i]);
            if (!normalized) continue;

            const key = questionKey(normalized);
            if (!key || seen.has(key)) continue;

            seen.add(key);
            allQuestions.push(normalized);
            added++;
        }

        if (shouldCache !== false && added > 0) cacheQuestions();
        console.log('[答题助手] 题库累计 ' + allQuestions.length + ' 题（新增 ' + added + '）');
        return added;
    }

    function saveData(data, url) {
        const added = mergeQuestions(data.data.questions, true);
        console.log('[答题助手] 已读取题库接口：' + url + '（新增 ' + added + ' 题）');
    }

    function clearCache() {
        allQuestions = [];
        try { localStorage.removeItem(STORAGE_KEY); } catch (error) {}
        console.log('[答题助手] 已清空本地题库缓存');
    }

    function isExamApi(url) {
        const keyword = String(CONFIG.apiKeyword || '').trim();
        return !!keyword && String(url || '').indexOf(keyword) !== -1;
    }

    // ============================================================
    // 被动拦截 fetch
    // ============================================================

    const originalFetch = window.fetch;
    if (originalFetch) {
        window.fetch = function (resource) {
            const args = arguments;
            const url = typeof resource === 'string'
                ? resource
                : resource && resource.url
                    ? resource.url
                    : String(resource || '');

            const responsePromise = originalFetch.apply(this, args);

            if (isExamApi(url)) {
                responsePromise.then(function (response) {
                    response.clone().text().then(function (text) {
                        try {
                            const data = JSON.parse(text);
                            if (isQuestionData(data)) saveData(data, url);
                        } catch (error) {}
                    }).catch(function () {});
                }).catch(function () {});
            }

            return responsePromise;
        };
    }

    // ============================================================
    // 被动拦截 XMLHttpRequest
    // ============================================================

    const originalOpen = XMLHttpRequest.prototype.open;
    const originalSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function (method, url) {
        this.__examHelperUrl = typeof url === 'string'
            ? url
            : url && url.href
                ? url.href
                : String(url || '');
        return originalOpen.apply(this, arguments);
    };

    XMLHttpRequest.prototype.send = function () {
        const request = this;
        const url = request.__examHelperUrl || '';

        if (isExamApi(url)) {
            request.addEventListener('load', function () {
                try {
                    const data = JSON.parse(request.responseText);
                    if (isQuestionData(data)) saveData(data, url);
                } catch (error) {}
            });
        }

        return originalSend.apply(this, arguments);
    };

    // ============================================================
    // 页面选项与题目匹配
    // ============================================================

    function getPageOptions() {
        const items = Array.prototype.slice.call(
            document.querySelectorAll(CONFIG.optionSelector)
        );

        const options = items.map(function (item, index) {
            const textElement = item.querySelector(CONFIG.optionTextSelector) || item;
            const fullText = cleanText(textElement.textContent);
            const prefixMatch = fullText.match(/^([A-Z])[、.．:\s]/i);

            return {
                element: item,
                fullText: fullText,
                text: stripOptionPrefix(fullText),
                prefix: prefixMatch ? prefixMatch[1].toUpperCase() : String.fromCharCode(65 + index)
            };
        }).filter(function (option) { return option.text; });

        return options;
    }

    function pageQuestionKey(options) {
        return options
            .map(function (option) { return option.text; })
            .sort()
            .join('|');
    }

    function buildQuestionIndex() {
        const byOptions = {};
        const byTitle = {};

        for (let i = 0; i < allQuestions.length; i++) {
            const question = allQuestions[i];
            const key = questionKey(question);
            if (key) byOptions[key] = question;

            if (question.title && question.title.length > 3) {
                const titleKey = question.title.substring(0, 12);
                if (!byTitle[titleKey]) byTitle[titleKey] = question;
            }
        }

        return { byOptions: byOptions, byTitle: byTitle };
    }

    function getCurrentTitle() {
        const selectors = [
            '.item-title .flex-1',
            '.question-title',
            '.topic-title',
            '[class*="question-title"]',
            '[class*="topic-title"]'
        ];

        for (let i = 0; i < selectors.length; i++) {
            const element = document.querySelector(selectors[i]);
            if (!element) continue;

            const title = cleanText(element.textContent)
                .replace(/^\d+[、.．:\s]\s*/, '')
                .substring(0, 12);
            if (title) return title;
        }

        return '';
    }

    function getCurrentPage() {
        const bodyText = document.body ? document.body.innerText : '';
        const match = bodyText.match(/(\d+)\s*\/\s*(\d+)\s*题?/);
        return match
            ? { current: parseInt(match[1], 10), total: parseInt(match[2], 10) }
            : null;
    }

    function normalizeAnswerTarget(answer) {
        return cleanText(answer).replace(/[、.．:\s]+$/, '').toUpperCase();
    }

    function optionMatchesAnswer(option, answer) {
        const target = normalizeAnswerTarget(answer);
        if (!target) return false;

        if (option.prefix === target) return true;
        if (normalizeAnswerTarget(option.fullText) === target) return true;
        if (cleanText(option.text).toUpperCase() === target) return true;

        return false;
    }

    // ============================================================
    // 页面按钮查找
    // ============================================================

    function containsConfiguredText(element, texts) {
        const value = cleanText(element && element.textContent);
        return texts.some(function (text) {
            return value.indexOf(text) !== -1;
        });
    }

    function findButtonByTexts(texts) {
        const elements = document.querySelectorAll('button, [role="button"], .van-button');
        for (let i = 0; i < elements.length; i++) {
            if (containsConfiguredText(elements[i], texts)) return elements[i];
        }
        return null;
    }

    function findNextButton() {
        return findButtonByTexts(CONFIG.nextButtonTexts);
    }

    function findSubmitButton() {
        return findButtonByTexts(CONFIG.submitButtonTexts);
    }

    // ============================================================
    // 主动获取题库
    // ============================================================

    async function fetchConfiguredQuestionData() {
        const baseUrl = String(CONFIG.apiBaseUrl || '').replace(/\/+$/, '');
        if (!baseUrl || !Array.isArray(CONFIG.activePaths) || CONFIG.activePaths.length === 0) {
            return false;
        }

        let token = '';
        if (CONFIG.tokenStorageKey) {
            try { token = localStorage.getItem(CONFIG.tokenStorageKey) || ''; } catch (error) {}
        }

        let fetched = false;

        for (let i = 0; i < CONFIG.activePaths.length; i++) {
            const path = CONFIG.activePaths[i];
            const headers = {};
            if (token) headers.Authorization = 'Bearer ' + token;

            try {
                const response = await originalFetch(baseUrl + path, {
                    credentials: 'include',
                    headers: headers
                });
                const data = await response.json();
                if (isQuestionData(data)) {
                    saveData(data, baseUrl + path);
                    fetched = true;
                }
            } catch (error) {
                console.log('[答题助手] 主动请求失败：' + path);
            }
        }

        return fetched;
    }

    // ============================================================
    // 答题流程
    // ============================================================

    async function startAnswer() {
        if (isAnswering) return;

        stopRequested = false;
        if (allQuestions.length === 0) restoreQuestions();

        if (allQuestions.length === 0) {
            setButtonStatus('…', '#f39c12');
            console.log('[答题助手] 尚未捕获题库，尝试主动获取');

            const fetched = await fetchConfiguredQuestionData();
            if (!fetched && allQuestions.length === 0) {
                setButtonStatus('答', '#667eea');
                alert('[答题助手] 尚未获取兼容题库。请确认配置、登录状态和接口响应结构。');
                return;
            }
        }

        isAnswering = true;
        setButtonStatus('…', '#8e8e8e');

        const index = buildQuestionIndex();
        let answeredCount = 0;
        let failedCount = 0;
        let lastPage = -1;
        let stuckCount = 0;

        console.log('[答题助手] 开始作答，题库共 ' + allQuestions.length + ' 题');

        while (true) {
            if (stopRequested) {
                console.log('[答题助手] 已中断，共处理 ' + answeredCount + ' 题');
                setButtonStatus('答', '#667eea');
                isAnswering = false;
                stopRequested = false;
                return;
            }

            await sleep(normalizedDelay());

            const pageOptions = getPageOptions();
            if (pageOptions.length < 2) {
                console.log('[答题助手] 未找到页面选项，停止');
                break;
            }

            const pageInfo = getCurrentPage();
            const current = pageInfo ? pageInfo.current : answeredCount + failedCount + 1;
            const total = pageInfo ? pageInfo.total : Infinity;

            let matched = index.byOptions[pageQuestionKey(pageOptions)];
            if (!matched) {
                const titleKey = getCurrentTitle();
                if (titleKey) matched = index.byTitle[titleKey];
            }

            if (!matched) {
                failedCount++;
                console.log('[答题助手] 第 ' + current + ' 题匹配失败');
            } else {
                answeredCount++;
                console.log('[答题助手] 第 ' + current + '/' + total + ' 题答案：' + matched.correctAnswer.join(','));

                for (let answerIndex = 0; answerIndex < matched.correctAnswer.length; answerIndex++) {
                    const answer = matched.correctAnswer[answerIndex];
                    for (let optionIndex = 0; optionIndex < pageOptions.length; optionIndex++) {
                        if (!optionMatchesAnswer(pageOptions[optionIndex], answer)) continue;
                        pageOptions[optionIndex].element.click();
                        await sleep(Math.max(80, Math.floor(normalizedDelay() / 2)));
                        break;
                    }
                }
            }

            if (current >= total) {
                console.log('[答题助手] 已处理最后一题');
                break;
            }

            const nextButton = findNextButton();
            if (!nextButton) {
                console.log('[答题助手] 未找到下一题按钮，停止');
                break;
            }

            nextButton.click();
            await sleep(Math.max(400, normalizedDelay()));

            const nextPageInfo = getCurrentPage();
            const nextPage = nextPageInfo ? nextPageInfo.current : -1;
            if (nextPage === lastPage) {
                stuckCount++;
                if (stuckCount >= 5) {
                    console.log('[答题助手] 页面进度长时间未变化，停止');
                    break;
                }
            } else {
                stuckCount = 0;
                lastPage = nextPage;
            }
        }

        setButtonStatus('✓', '#27ae60');
        console.log('[答题助手] 完成：成功 ' + answeredCount + ' 题，失败 ' + failedCount + ' 题');

        if (CONFIG.autoSubmit) {
            await sleep(800);
            const submitButton = findSubmitButton();
            if (submitButton) {
                submitButton.click();
                console.log('[答题助手] 已点击提交按钮');
            }
        }

        isAnswering = false;
    }

    // ============================================================
    // 悬浮按钮
    // ============================================================

    function setButtonStatus(text, color) {
        const button = document.querySelector('.eh-plain-api-button');
        if (!button) return;
        button.textContent = text;
        button.style.background = color;
    }

    function showButton() {
        if (!document.body || document.querySelector('.eh-plain-api-button')) return;

        const button = document.createElement('div');
        button.className = 'eh-plain-api-button';
        button.textContent = '答';
        button.title = '单击开始或停止，双击清空题库缓存';

        Object.assign(button.style, {
            position: 'fixed',
            right: '20px',
            bottom: '20px',
            zIndex: '999999',
            width: '38px',
            height: '38px',
            lineHeight: '38px',
            textAlign: 'center',
            borderRadius: '50%',
            background: '#667eea',
            color: '#fff',
            fontFamily: 'sans-serif',
            fontSize: '16px',
            fontWeight: 'bold',
            cursor: 'grab',
            userSelect: 'none',
            boxShadow: '0 2px 10px rgba(0,0,0,.3)'
        });

        let dragged = false;
        let startX = 0;
        let startY = 0;
        let originalX = 0;
        let originalY = 0;
        let clickTimer = null;

        button.addEventListener('mousedown', function (event) {
            dragged = false;
            startX = event.clientX;
            startY = event.clientY;
            const rect = button.getBoundingClientRect();
            originalX = rect.left;
            originalY = rect.top;
            button.style.cursor = 'grabbing';

            function onMove(moveEvent) {
                const deltaX = moveEvent.clientX - startX;
                const deltaY = moveEvent.clientY - startY;
                if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) dragged = true;
                button.style.left = originalX + deltaX + 'px';
                button.style.top = originalY + deltaY + 'px';
                button.style.right = 'auto';
                button.style.bottom = 'auto';
            }

            function onUp() {
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup', onUp);
                button.style.cursor = 'grab';
            }

            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
            event.preventDefault();
        });

        button.addEventListener('click', function () {
            if (dragged) {
                dragged = false;
                return;
            }

            if (clickTimer) {
                clearTimeout(clickTimer);
                clickTimer = null;
                clearCache();
                setButtonStatus('清', '#e67e22');
                setTimeout(function () { setButtonStatus('答', '#667eea'); }, 800);
                return;
            }

            clickTimer = setTimeout(function () {
                clickTimer = null;
                if (isAnswering) {
                    stopRequested = true;
                    setButtonStatus('停', '#e74c3c');
                    console.log('[答题助手] 正在停止');
                } else {
                    startAnswer().catch(function (error) {
                        isAnswering = false;
                        setButtonStatus('答', '#667eea');
                        console.log('[答题助手] 运行失败：' + error.message);
                    });
                }
            }, 260);
        });

        document.body.appendChild(button);
    }

    restoreQuestions();
    showButton();
    setTimeout(showButton, 1000);
    setTimeout(showButton, 3000);
})();
