// --- Configuration & State ---
const CONFIG = {
    colors: {
        background: '#0f172a',
        accent: '#6366f1',
        accentTransparent: 'rgba(99, 102, 241, 0.2)',
        success: '#10b981',
        text: '#94a3b8',
        textHighlight: '#f8fafc',
        chartColors: [
            '#6366f1', '#10b981', '#f59e0b', '#ef4444', '#ec4899',
            '#8b5cf6', '#06b6d4', '#eab308', '#f97316', '#14b8a6'
        ]
    },
    sectors: [
        "Agriculture, hunting, forestry, fishing (ISIC A-B)",
        "Manufacturing (ISIC D)",
        "Construction (ISIC F)",
        "Wholesale, retail trade, restaurants and hotels (ISIC G-H)",
        "Transport, storage and communication (ISIC I)",
        "Other Activities (ISIC J-P)"
    ],
    sectorLabels: ["Agriculture", "Manufacturing", "Construction", "Trade & Hospitality", "Transport", "Other Services"]
};

// Global State
const state = {
    data: [], // Raw data
    years: [], // Available years
    meta: {
        countries: [],
        metrics: []
    },
    selection: {
        countries: new Set(), // Set of country names
        yearRange: [1970, 2021],
        metric: 'GDP'
    },
    charts: {
        trend: null,
        sector: null,
        scatter: null,
        bar: null
    }
};

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    initChartDefaults();
    initListeners();
    // Attempt Auto-load
    loadData('Global Economy Indicators.csv');
});

function initChartDefaults() {
    Chart.defaults.font.family = "'Outfit', sans-serif";
    Chart.defaults.color = CONFIG.colors.text;
    Chart.defaults.borderColor = 'rgba(148, 163, 184, 0.1)';
    Chart.defaults.plugins.tooltip.backgroundColor = 'rgba(30, 41, 59, 0.9)';
    Chart.defaults.plugins.tooltip.titleColor = '#f8fafc';
    Chart.defaults.plugins.tooltip.padding = 10;
    Chart.defaults.plugins.legend.labels.usePointStyle = true;
}

function initListeners() {
    // Nav
    document.getElementById('nav-overview').addEventListener('click', (e) => {
        e.preventDefault();
        switchView('overview');
    });
    document.getElementById('nav-report').addEventListener('click', (e) => {
        e.preventDefault();
        switchView('report');
    });

    // File Upload Fallback
    document.getElementById('csv-upload').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            Papa.parse(file, {
                header: true,
                dynamicTyping: true,
                skipEmptyLines: true,
                transformHeader: h => h.trim(), // Fix: Trim spaces from headers
                complete: (results) => {
                    processData(results.data);
                    // Hide upload prompt if successful
                    document.getElementById('upload-fallback').classList.add('hidden');
                },
                error: (err) => alert("Error parsing file: " + err.message)
            });
        }
    });

    // Controls
    const metricSelect = document.getElementById('metric-select');
    const rangeStart = document.getElementById('year-start');
    const rangeEnd = document.getElementById('year-end');

    metricSelect.addEventListener('change', (e) => {
        state.selection.metric = e.target.value;
        updateDashboard();
    });

    // Debounced range update
    const updateRange = () => {
        const v1 = parseInt(rangeStart.value);
        const v2 = parseInt(rangeEnd.value);
        state.selection.yearRange = [Math.min(v1, v2), Math.max(v1, v2)];
        document.getElementById('year-label').textContent = `${state.selection.yearRange[0]} - ${state.selection.yearRange[1]}`;
        updateDashboard();
    };

    rangeStart.addEventListener('input', updateRange);
    rangeEnd.addEventListener('input', updateRange);
}

function loadData(url) {
    Papa.parse(url, {
        download: true,
        header: true,
        dynamicTyping: true,
        skipEmptyLines: true,
        transformHeader: h => h.trim(), // Fix: Trim spaces from headers
        complete: (results) => {
            if (results.data && results.data.length > 0) {
                processData(results.data);
            } else {
                showUploadFallback();
            }
        },
        error: (err) => {
            console.warn("Auto-load failed (likely CORS), showing manual upload.", err);
            showUploadFallback();
        }
    });
}

function showUploadFallback() {
    const fallback = document.getElementById('upload-fallback');
    fallback.classList.remove('hidden');
    // Optional: Alert user only if they can't see the UI change clearly
    console.log("Please upload the dataset manually.");
}

function processData(rawData) {
    // Filter out bad rows
    state.data = rawData.filter(d => d.Country && d.Year);

    // Extract Metadata
    state.years = [...new Set(state.data.map(d => d.Year))].sort((a, b) => a - b);
    state.meta.countries = [...new Set(state.data.map(d => d.Country))].sort();

    // Aliasing common metrics map for easier access/cleaning
    // Note: Headers are now TRIMMED, so we don't need padding spaces
    state.data.forEach(d => {
        d.GDP = d["Gross Domestic Product (GDP)"];
        d.Population = d["Population"];
        d.GNI = d["Gross National Income(GNI) in USD"];
        d.Exports = d["Exports of goods and services"];
        d.Capital = d["Gross capital formation"];
    });

    // Set Slider Limits
    if (state.years.length > 0) {
        const minYear = state.years[0];
        const maxYear = state.years[state.years.length - 1];
        const rStart = document.getElementById('year-start');
        const rEnd = document.getElementById('year-end');

        rStart.min = minYear; rStart.max = maxYear; rStart.value = minYear;
        rEnd.min = minYear; rEnd.max = maxYear; rEnd.value = maxYear;
        state.selection.yearRange = [minYear, maxYear];

        document.getElementById('year-label').textContent = `${minYear} - ${maxYear}`;
    }

    updateDashboard();
}

// --- Core Update Loop ---
function updateDashboard() {
    renderTrendChart();
    renderSectorChart();
    renderBarChart();
}

// --- Brushing & Linking Logic ---
function toggleCountrySelection(country) {
    if (state.selection.countries.has(country)) {
        state.selection.countries.delete(country);
    } else {
        state.selection.countries.add(country);
    }
    // Update all charts to reflect selection
    updateDashboard();
}

// --- Visualizations ---

function renderTrendChart() {
    const ctx = document.getElementById('trendChart').getContext('2d');
    const [start, end] = state.selection.yearRange;

    // Group: Global Average + Selected Countries
    const years = state.years.filter(y => y >= start && y <= end);
    const datasets = [];

    // Global Dataset
    const globalData = years.map(y => {
        // Avg of all countries for that year
        const yearRow = state.data.filter(d => d.Year === y);
        const sum = yearRow.reduce((a, b) => a + (b[state.selection.metric] || 0), 0);
        return yearRow.length ? sum / yearRow.length : 0; // Avg
    });

    datasets.push({
        label: 'Global Average',
        data: globalData,
        borderColor: '#94a3b8',
        borderDash: [5, 5],
        borderWidth: 2,
        pointRadius: 0,
        tension: 0.4
    });

    // Selected Countries Datasets
    let colorIdx = 0;
    state.selection.countries.forEach(country => {
        const cData = years.map(y => {
            const row = state.data.find(d => d.Country === country && d.Year === y);
            return row ? row[state.selection.metric] : null;
        });
        datasets.push({
            label: country,
            data: cData,
            borderColor: CONFIG.colors.chartColors[colorIdx % CONFIG.colors.chartColors.length],
            borderWidth: 2,
            tension: 0.3,
            fill: false
        });
        colorIdx++;
    });

    if (state.charts.trend) state.charts.trend.destroy();

    state.charts.trend = new Chart(ctx, {
        type: 'line',
        data: { labels: years, datasets: datasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            scales: {
                y: { grid: { color: 'rgba(255,255,255,0.05)' }, title: { display: true, text: state.selection.metric } },
                x: { grid: { display: false } }
            },
            plugins: {
                legend: { position: 'top', align: 'end' }
            }
        }
    });
}

function renderSectorChart() {
    const ctx = document.getElementById('sectorChart').getContext('2d');
    const [start, end] = state.selection.yearRange;
    // Data Source: If 1 country selected, show ITS sectors. If multiple or none, show Global Avg sectors.

    const targetCountries = state.selection.countries.size > 0 ? Array.from(state.selection.countries) : state.meta.countries;
    const years = state.years.filter(y => y >= start && y <= end);

    // Aggregate sectors for targetCountries per year
    const sectorData = CONFIG.sectors.map(sector => {
        return years.map(y => {
            const rows = state.data.filter(d => d.Year === y && targetCountries.includes(d.Country));
            const sum = rows.reduce((a, b) => a + (b[sector] || 0), 0);
            return rows.length ? sum / rows.length : 0; // Average value added
        });
    });

    const datasets = sectorData.map((data, i) => ({
        label: CONFIG.sectorLabels[i],
        data: data,
        backgroundColor: hexToRgbA(CONFIG.colors.chartColors[i], 0.6),
        borderColor: CONFIG.colors.chartColors[i],
        fill: true,
        pointRadius: 0
    }));

    if (state.charts.sector) state.charts.sector.destroy();

    state.charts.sector = new Chart(ctx, {
        type: 'line',
        data: { labels: years, datasets: datasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { tooltip: { mode: 'index' } },
            scales: {
                y: { stacked: true, display: false },
                x: { display: false }
            },
            elements: { line: { tension: 0.4 } }
        }
    });
}

// renderScatterChart - Removed

function renderBarChart() {
    // Top 10 Countries by Metric (Latest selected year)
    const ctx = document.getElementById('barChart').getContext('2d');
    const year = state.selection.yearRange[1];

    // Get data for that year
    const yearData = state.data.filter(d => d.Year === year && typeof d[state.selection.metric] === 'number');
    yearData.sort((a, b) => b[state.selection.metric] - a[state.selection.metric]);

    const top10 = yearData.slice(0, 10);

    const labels = top10.map(d => d.Country);
    const values = top10.map(d => d[state.selection.metric]);
    const bgColors = top10.map(d => state.selection.countries.has(d.Country) ? CONFIG.colors.accent : CONFIG.colors.chartColors[2]);

    if (state.charts.bar) state.charts.bar.destroy();

    state.charts.bar = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: `Top in ${year}`,
                data: values,
                backgroundColor: bgColors,
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            indexAxis: 'y', // Horizontal Bar
            scales: {
                x: { grid: { display: false } },
                y: { grid: { display: false } }
            },
            plugins: { legend: { display: false } },
            onClick: (e, elements) => {
                if (elements.length > 0) {
                    const idx = elements[0].index;
                    toggleCountrySelection(labels[idx]);
                }
            }
        }
    });
}

// --- Utils ---
function switchView(viewName) {
    const overviewNav = document.getElementById('nav-overview');
    const reportNav = document.getElementById('nav-report');
    const overviewView = document.getElementById('overview-view');
    const reportView = document.getElementById('report-view');

    if (viewName === 'overview') {
        overviewNav.classList.add('active');
        reportNav.classList.remove('active');
        overviewView.classList.remove('hidden');
        reportView.classList.add('hidden');
    } else {
        overviewNav.classList.remove('active');
        reportNav.classList.add('active');
        overviewView.classList.add('hidden');
        reportView.classList.remove('hidden');

        generateReport();
    }
}

function generateReport() {
    // 1. Update Date & Metadata
    document.getElementById('report-date').innerText = "Generated on " + new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    document.getElementById('report-range').innerText = `${state.selection.yearRange[0]} - ${state.selection.yearRange[1]}`;

    // 2. Capture Chart Snapshots
    // Note: Chart.js canvas needs to be active/rendered to capture properly.
    // Since we just hid overview, they might still be 'painted'. 

    if (state.charts.trend) {
        const trendImg = state.charts.trend.toBase64Image();
        document.getElementById('report-img-trend').src = trendImg;
    }

    if (state.charts.sector) {
        const sectorImg = state.charts.sector.toBase64Image();
        document.getElementById('report-img-sector').src = sectorImg;
    }

    if (state.charts.bar) {
        const barImg = state.charts.bar.toBase64Image();
        document.getElementById('report-img-bar').src = barImg;
    }

    // Check for "Lucide" icons again since we added new ones (printer)
    lucide.createIcons();
}

function formatCurrency(val) {
    if (val >= 1e9) return '$' + (val / 1e9).toFixed(1) + 'B';
    if (val >= 1e6) return '$' + (val / 1e6).toFixed(1) + 'M';
    return val.toLocaleString();
}

function formatNumber(val) {
    if (val >= 1e6) return (val / 1e6).toFixed(1) + 'M';
    return val.toLocaleString();
}

function hexToRgbA(hex, alpha) {
    let c;
    if (/^#([A-Fa-f0-9]{3}){1,2}$/.test(hex)) {
        c = hex.substring(1).split('');
        if (c.length == 3) {
            c = [c[0], c[0], c[1], c[1], c[2], c[2]];
        }
        c = '0x' + c.join('');
        return 'rgba(' + [(c >> 16) & 255, (c >> 8) & 255, c & 255].join(',') + ',' + alpha + ')';
    }
    return hex; // fallback
}
