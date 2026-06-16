/**
 * BigQuery Release Notes Explorer & Tweet Composer
 * Frontend Logic (Vanilla JS)
 */

document.addEventListener('DOMContentLoaded', () => {
    // App State
    let state = {
        updates: [],
        filteredUpdates: [],
        selectedUpdate: null,
        activeFilter: 'all',
        searchQuery: '',
        lastUpdatedEpoch: 0
    };

    // DOM Elements Cache
    const elements = {
        btnRefresh: document.getElementById('btn-refresh'),
        iconRefresh: document.getElementById('icon-refresh'),
        lastUpdatedText: document.getElementById('last-updated-text'),
        searchInput: document.getElementById('search-input'),
        btnClearSearch: document.getElementById('btn-clear-search'),
        filterPills: document.getElementById('filter-pills'),
        resultsCount: document.getElementById('results-count'),
        warningBanner: document.getElementById('warning-banner'),
        feedLoading: document.getElementById('feed-loading'),
        feedError: document.getElementById('feed-error'),
        errorMessage: document.getElementById('error-message'),
        btnRetry: document.getElementById('btn-retry'),
        feedList: document.getElementById('feed-list'),
        
        // Composer Elements
        composerCard: document.getElementById('composer-card'),
        composerEmpty: document.getElementById('composer-empty'),
        composerActive: document.getElementById('composer-active'),
        btnDeselect: document.getElementById('btn-deselect'),
        composerTag: document.getElementById('composer-tag'),
        composerDate: document.getElementById('composer-date'),
        tweetTextarea: document.getElementById('tweet-textarea'),
        charProgress: document.getElementById('char-progress'),
        charCount: document.getElementById('char-count'),
        btnCopyTweet: document.getElementById('btn-copy-tweet'),
        copyBtnText: document.getElementById('copy-btn-text'),
        btnTweet: document.getElementById('btn-tweet'),
        composerDocLink: document.getElementById('composer-doc-link'),
        toast: document.getElementById('toast'),
        
        // Presets
        templateInformal: document.getElementById('template-informal'),
        templateFormal: document.getElementById('template-formal'),
        templateConcise: document.getElementById('template-concise'),
        templateReset: document.getElementById('template-reset')
    };

    // Initialize the app
    init();

    function init() {
        // Event Listeners
        elements.btnRefresh.addEventListener('click', () => fetchReleases(true));
        elements.btnRetry.addEventListener('click', () => fetchReleases(true));
        elements.searchInput.addEventListener('input', handleSearchInput);
        elements.btnClearSearch.addEventListener('click', clearSearch);
        elements.filterPills.addEventListener('click', handleFilterClick);
        elements.btnDeselect.addEventListener('click', deselectUpdate);
        elements.tweetTextarea.addEventListener('input', updateCharCounter);
        elements.btnCopyTweet.addEventListener('click', copyTweetToClipboard);
        elements.btnTweet.addEventListener('click', shareOnTwitter);
        
        // Template Presets Listeners
        elements.templateInformal.addEventListener('click', () => applyTemplate('informal'));
        elements.templateFormal.addEventListener('click', () => applyTemplate('formal'));
        elements.templateConcise.addEventListener('click', () => applyTemplate('concise'));
        elements.templateReset.addEventListener('click', () => applyTemplate('reset'));

        // Load Initial Release Notes
        fetchReleases(false);
    }

    // --- API Calls ---
    async function fetchReleases(forceRefresh = false) {
        showLoading(true);
        deselectUpdate();
        
        if (forceRefresh) {
            elements.btnRefresh.classList.add('spinning');
        }

        try {
            const response = await fetch(`/api/releases${forceRefresh ? '?refresh=true' : ''}`);
            if (!response.ok) {
                const errData = await response.json();
                throw new Error(errData.error || `HTTP error! Status: ${response.status}`);
            }

            const data = await response.json();
            
            state.updates = data.updates || [];
            state.lastUpdatedEpoch = data.last_updated;
            
            // Render warning if stale cache returned
            if (data.warning) {
                elements.warningBanner.textContent = data.warning;
                elements.warningBanner.style.display = 'block';
            } else {
                elements.warningBanner.style.display = 'none';
            }

            updateLastUpdatedTime();
            applyFiltersAndSearch();
            showLoading(false);
        } catch (error) {
            console.error('Fetch error:', error);
            showError(error.message);
        } finally {
            elements.btnRefresh.classList.remove('spinning');
        }
    }

    // --- Render Logic ---
    function renderFeedList() {
        elements.feedList.innerHTML = '';
        
        if (state.filteredUpdates.length === 0) {
            elements.feedList.innerHTML = `
                <div class="loading-state" style="padding: 40px 20px;">
                    <h3>No updates found</h3>
                    <p>Try modifying your search query or filters.</p>
                </div>
            `;
            elements.resultsCount.textContent = '0 updates found';
            return;
        }

        elements.resultsCount.textContent = `${state.filteredUpdates.length} update${state.filteredUpdates.length > 1 ? 's' : ''} found`;

        state.filteredUpdates.forEach(update => {
            const card = document.createElement('div');
            card.className = `release-card ${state.selectedUpdate && state.selectedUpdate.id === update.id ? 'selected' : ''}`;
            card.dataset.id = update.id;
            
            const badgeClass = update.type.toLowerCase();
            
            card.innerHTML = `
                <div class="card-header">
                    <span class="badge ${badgeClass}">${update.type}</span>
                    <span class="card-date">${update.date}</span>
                </div>
                <div class="card-content">${update.html}</div>
                <div class="card-footer">
                    <button class="btn btn-card-tweet" aria-label="Tweet about this update">
                        Select to Tweet
                    </button>
                </div>
            `;
            
            // Selection events (card click or button click)
            card.addEventListener('click', (e) => {
                // If they click on a link inside the card description, don't trigger select
                if (e.target.tagName.toLowerCase() === 'a') return;
                
                selectUpdate(update);
            });
            
            elements.feedList.appendChild(card);
        });
    }

    // --- Selection and Composer ---
    function selectUpdate(update) {
        state.selectedUpdate = update;
        
        // Highlight active card
        document.querySelectorAll('.release-card').forEach(card => {
            if (card.dataset.id === update.id) {
                card.classList.add('selected');
            } else {
                card.classList.remove('selected');
            }
        });
        
        // Update Composer View
        elements.composerCard.classList.remove('empty-state');
        elements.composerEmpty.style.display = 'none';
        elements.composerActive.style.display = 'flex';
        
        elements.composerTag.className = `badge ${update.type.toLowerCase()}`;
        elements.composerTag.textContent = update.type;
        elements.composerDate.textContent = update.date;
        
        // Setup official documentation link
        if (update.url) {
            elements.composerDocLink.href = update.url;
            elements.composerDocLink.style.display = 'flex';
        } else {
            elements.composerDocLink.style.display = 'none';
        }
        
        // Pre-fill tweet content using default preset
        applyTemplate('reset');
    }

    function deselectUpdate() {
        state.selectedUpdate = null;
        
        document.querySelectorAll('.release-card').forEach(card => {
            card.classList.remove('selected');
        });
        
        elements.composerCard.classList.add('empty-state');
        elements.composerEmpty.style.display = 'flex';
        elements.composerActive.style.display = 'none';
    }

    // --- Tweet Template Presets ---
    function applyTemplate(style) {
        if (!state.selectedUpdate) return;
        
        const update = state.selectedUpdate;
        const date = update.date;
        const type = update.type;
        
        // Extract text content and keep it reasonably short, strip excess spacing
        let rawText = update.text;
        
        // Max characters allowed for description within tweet templates to leave room for headers
        let maxDescLen = 180;
        if (rawText.length > maxDescLen) {
            rawText = rawText.substring(0, maxDescLen - 3) + '...';
        }

        let tweetText = '';
        
        switch (style) {
            case 'informal':
                tweetText = `🚀 BigQuery Update (${date}): New ${type} released!\n\n"${rawText}"\n\n#GoogleCloud #BigQuery`;
                break;
            case 'formal':
                tweetText = `📢 Google Cloud BigQuery Release Note (${date}) - ${type}:\n\n${rawText}\n\nRead more details here: ${update.url}`;
                break;
            case 'concise':
                tweetText = `⚡ BigQuery ${type} (${date}): ${rawText} #GCP`;
                break;
            case 'reset':
            default:
                // Normal default format
                tweetText = `BigQuery Release (${date}) - [${type}]: ${rawText}`;
                if (update.url) {
                    tweetText += `\nLink: ${update.url}`;
                }
                break;
        }

        elements.tweetTextarea.value = tweetText;
        updateCharCounter();
    }

    function updateCharCounter() {
        const text = elements.tweetTextarea.value;
        const count = text.length;
        const max = 280;
        
        elements.charCount.textContent = `${count} / ${max}`;
        
        // Update Progress Bar
        const percentage = Math.min((count / max) * 100, 100);
        elements.charProgress.style.width = `${percentage}%`;
        
        // Add color alerts based on count
        elements.charProgress.className = 'progress-bar';
        elements.charCount.className = 'char-count';
        
        if (count > 270) {
            elements.charProgress.classList.add('danger');
            elements.charCount.classList.add('danger');
        } else if (count > 240) {
            elements.charProgress.classList.add('warning');
        }

        // Enable/Disable Tweet Button
        elements.btnTweet.disabled = count === 0 || count > max;
    }

    // --- Action Button Events ---
    function copyTweetToClipboard() {
        const text = elements.tweetTextarea.value;
        if (!text) return;
        
        navigator.clipboard.writeText(text).then(() => {
            showToast('Copied to clipboard!');
            
            // Animation on copy button label
            elements.copyBtnText.textContent = 'Copied!';
            elements.btnCopyTweet.style.background = 'rgba(16, 185, 129, 0.15)';
            elements.btnCopyTweet.style.borderColor = '#10b981';
            
            setTimeout(() => {
                elements.copyBtnText.textContent = 'Copy Text';
                elements.btnCopyTweet.style.background = '';
                elements.btnCopyTweet.style.borderColor = '';
            }, 2000);
        }).catch(err => {
            console.error('Could not copy text: ', err);
            showToast('Failed to copy text', 'danger');
        });
    }

    function shareOnTwitter() {
        const text = elements.tweetTextarea.value;
        if (!text) return;
        
        // Open X/Twitter Intent
        const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(twitterUrl, '_blank', 'noopener,noreferrer');
    }

    // --- Search & Filtering Handler ---
    function handleSearchInput(e) {
        state.searchQuery = e.target.value.toLowerCase();
        
        if (state.searchQuery.length > 0) {
            elements.btnClearSearch.style.display = 'block';
        } else {
            elements.btnClearSearch.style.display = 'none';
        }
        
        applyFiltersAndSearch();
    }

    function clearSearch() {
        elements.searchInput.value = '';
        state.searchQuery = '';
        elements.btnClearSearch.style.display = 'none';
        applyFiltersAndSearch();
    }

    function handleFilterClick(e) {
        if (!e.target.classList.contains('pill-btn')) return;
        
        // Toggle Active Class
        document.querySelectorAll('.pill-btn').forEach(btn => btn.classList.remove('active'));
        e.target.classList.add('active');
        
        state.activeFilter = e.target.dataset.type;
        applyFiltersAndSearch();
    }

    function applyFiltersAndSearch() {
        state.filteredUpdates = state.updates.filter(update => {
            // Apply Type Filter
            const matchesType = (state.activeFilter === 'all') || 
                               (update.type.toLowerCase() === state.activeFilter.toLowerCase());
            
            // Apply Search Query Filter (Search in type, date, text, and html)
            const matchesSearch = !state.searchQuery || 
                                 update.type.toLowerCase().includes(state.searchQuery) ||
                                 update.date.toLowerCase().includes(state.searchQuery) ||
                                 update.text.toLowerCase().includes(state.searchQuery);
                                 
            return matchesType && matchesSearch;
        });

        renderFeedList();
    }

    // --- Helper UI States ---
    function showLoading(isLoading) {
        if (isLoading) {
            elements.feedLoading.style.display = 'flex';
            elements.feedError.style.display = 'none';
            elements.feedList.style.display = 'none';
        } else {
            elements.feedLoading.style.display = 'none';
            elements.feedList.style.display = 'flex';
        }
    }

    function showError(msg) {
        elements.feedLoading.style.display = 'none';
        elements.feedList.style.display = 'none';
        elements.errorMessage.textContent = msg;
        elements.feedError.style.display = 'flex';
    }

    function showToast(message, type = 'success') {
        elements.toast.textContent = message;
        elements.toast.style.background = type === 'danger' ? '#f43f5e' : '#10b981';
        elements.toast.classList.add('show');
        
        setTimeout(() => {
            elements.toast.classList.remove('show');
        }, 3000);
    }

    function updateLastUpdatedTime() {
        if (state.lastUpdatedEpoch === 0) {
            elements.lastUpdatedText.textContent = 'Never updated';
            return;
        }

        const date = new Date(state.lastUpdatedEpoch * 1000);
        elements.lastUpdatedText.textContent = `Last synchronized: ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
    }
});
