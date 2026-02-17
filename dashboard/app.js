// app.js

// --- Global State ---
const state = {
    year: 2020,
    chartType: 'scatter',
    xAxis: 'LifeExpectancy',
    yAxis: 'GDP_PC', // Default to Per Capita now
    sizeAxis: 'Population',
    colorAxis: 'Region',
    mapProjection: 'orthographic',

    selectedRegions: new Set(),
    selectedCountries: new Set(),
    searchQuery: '',

    isPlaying: false,
    playInterval: null,

    dataByCountry: {},
    allCountries: [],
    years: [],
    ranges: {}
};

// --- Configuration ---
const CONFIG = {
    colors: {
        'East Asia & Pacific': '#FF6B6B',
        'Europe & Central Asia': '#4ECDC4',
        'Latin America & Caribbean': '#FFD93D',
        'Middle East & North Africa': '#4FA3D1',
        'North America': '#A777E3',
        'South Asia': '#98C379',
        'Sub-Saharan Africa': '#95A5A6',
        'default': '#A8DADC'
    },
    axis: {
        'GDP': { title: 'Total GDP', type: 'log', format: 'currency' },
        'GDP_PC': { title: 'GDP per Capita', type: 'log', format: 'currency' },
        'LifeExpectancy': { title: 'Life Expectancy', type: 'linear', format: 'years' },
        'Literacy': { title: 'Literacy Rate', type: 'linear', format: 'percent', range: [0, 100] },
        'Electricity': { title: 'Access to Electricity', type: 'linear', format: 'percent', range: [0, 100] },
        'Population': { title: 'Population', type: 'log', format: 'people' }
    },
    layout: {
        font: { family: "'Inter', sans-serif", size: 12, color: '#E0E0E0' },
        titlefont: { family: "'Inter', sans-serif", size: 18, color: '#FFFFFF' },
        plot_bgcolor: '#0E0E0E',
        paper_bgcolor: '#0E0E0E',
        hovermode: 'closest',
        margin: { l: 60, r: 20, t: 80, b: 60 },
        showlegend: false
    }
};

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    if (!window.DASHBOARD_DATA) return alert("Data failed to load.");
    processData(window.DASHBOARD_DATA);
    initUI();
    initChatbot();
    initDraggableChatbot();
    initStoryMode();
});

// --- Data Processing ---
function processData(rawData) {
    state.allCountries = rawData.filter(d => d.Region);
    state.dataByCountry = {};
    const yearsSet = new Set();
    const metrics = ['GDP', 'LifeExpectancy', 'Literacy', 'Electricity', 'Population'];

    // Reset ranges including new GDP_PC
    state.ranges['GDP_PC'] = { min: Infinity, max: -Infinity };
    metrics.forEach(m => state.ranges[m] = { min: Infinity, max: -Infinity });

    state.allCountries.forEach(c => {
        state.dataByCountry[c.CountryName] = c;
        if (c.Data) {
            Object.keys(c.Data).forEach(y => {
                yearsSet.add(parseInt(y));

                // Calculate GDP Per Capita
                const gdp = c.Data[y]['GDP'];
                const pop = c.Data[y]['Population'];
                if (gdp && pop > 0) {
                    c.Data[y]['GDP_PC'] = gdp / pop;
                    // Update PC range
                    if (c.Data[y]['GDP_PC'] < state.ranges['GDP_PC'].min) state.ranges['GDP_PC'].min = c.Data[y]['GDP_PC'];
                    if (c.Data[y]['GDP_PC'] > state.ranges['GDP_PC'].max) state.ranges['GDP_PC'].max = c.Data[y]['GDP_PC'];
                }

                // Update Standard Ranges
                metrics.forEach(m => {
                    const val = c.Data[y][m];
                    if (val !== null && val !== undefined) {
                        if (CONFIG.axis[m].type === 'log' && val <= 0) return;
                        if (val < state.ranges[m].min) state.ranges[m].min = val;
                        if (val > state.ranges[m].max) state.ranges[m].max = val;
                    }
                });
            });
        }
        if (c.Region) state.selectedRegions.add(c.Region);
    });

    state.years = Array.from(yearsSet).sort((a, b) => a - b);

    const slider = document.getElementById('yearSlider');
    slider.min = state.years[0];
    slider.max = state.years[state.years.length - 1];
    slider.value = state.year;
}

// --- UI Interaction ---
function initUI() {
    renderRegionFilters();

    // Navigation and Toggles
    document.getElementById('enterBtn').addEventListener('click', () => {
        document.getElementById('landing-page').style.display = 'none';
        document.getElementById('dashboard-app').style.display = 'flex';
        renderChart();
    });

    document.getElementById('backBtn').addEventListener('click', () => {
        document.getElementById('dashboard-app').style.display = 'none';
        document.getElementById('landing-page').style.display = 'flex';
    });

    document.getElementById('yearSlider').addEventListener('input', (e) => {
        state.year = parseInt(e.target.value);
        document.getElementById('yearVal').textContent = state.year;
        if (!state.isPlaying) renderChart(true);
    });

    document.getElementById('playBtn').addEventListener('click', togglePlay);

    // Populate Selects with new Metric
    updateDropdowns();

    bindSelect('chartTypeSelect', 'chartType');
    bindSelect('xAxisSelect', 'xAxis');
    bindSelect('yAxisSelect', 'yAxis');
    bindSelect('sizeSelect', 'sizeAxis');

    // Map Toggle
    const mapToggle = document.getElementById('mapProjectionToggle');
    if (mapToggle) {
        mapToggle.checked = true;
        mapToggle.addEventListener('change', (e) => {
            state.mapProjection = e.target.checked ? 'orthographic' : 'natural earth';
            renderChart();
        });
    }

    // Search
    document.getElementById('countrySearch').addEventListener('input', (e) => {
        state.searchQuery = e.target.value.toLowerCase();
        renderCountryList();
    });

    // Tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            if (btn.dataset.tab === 'regions') {
                document.getElementById('regionFilters').classList.remove('hidden');
                document.getElementById('countryList').classList.add('hidden');
            } else {
                document.getElementById('regionFilters').classList.add('hidden');
                document.getElementById('countryList').classList.remove('hidden');
                renderCountryList();
            }
        });
    });
}

function updateDropdowns() {
    // Helper to add GDP_PC to selects if not present (or just hardcode in HTML, but logic here is safer)
    const selects = ['xAxisSelect', 'yAxisSelect'];
    selects.forEach(id => {
        const sel = document.getElementById(id);
        // Clear and Rebuild to ensure order
        sel.innerHTML = `
            <option value="GDP_PC">GDP per capita</option>
            <option value="GDP">Total GDP</option>
            <option value="LifeExpectancy">Life Expectancy</option>
            <option value="Literacy">Literacy Rate</option>
            <option value="Electricity">Electricity Access</option>
            <option value="Population">Population</option>
        `;
    });
    // Set Defaults
    document.getElementById('xAxisSelect').value = 'GDP_PC';
    document.getElementById('yAxisSelect').value = 'LifeExpectancy';
}

function bindSelect(id, key) {
    document.getElementById(id).addEventListener('change', (e) => {
        state[key] = e.target.value;
        renderChart();
    });
}

function renderRegionFilters() {
    const list = document.getElementById('regionFilters');
    list.innerHTML = '';
    const regions = Array.from(state.selectedRegions).sort();
    regions.forEach(r => {
        const div = document.createElement('div');
        div.className = 'checkbox-item';
        div.innerHTML = `<input type="checkbox" checked value="${r}"><span style="color:${CONFIG.colors[r]}">●</span> ${r}`;
        div.querySelector('input').addEventListener('change', (e) => {
            if (e.target.checked) state.selectedRegions.add(r); else state.selectedRegions.delete(r);
            renderChart();
        });
        list.appendChild(div);
    });
}

function renderCountryList() {
    const list = document.getElementById('countryList');
    list.innerHTML = '';
    const matches = state.allCountries.filter(c => c.CountryName.toLowerCase().includes(state.searchQuery));

    matches.sort((a, b) => {
        const aS = state.selectedCountries.has(a.CountryName);
        const bS = state.selectedCountries.has(b.CountryName);
        if (aS && !bS) return -1; if (!aS && bS) return 1;
        return a.CountryName.localeCompare(b.CountryName);
    });

    matches.slice(0, 100).forEach(c => {
        const div = document.createElement('div');
        div.className = 'checkbox-item';
        const isSel = state.selectedCountries.has(c.CountryName);
        if (isSel) div.classList.add('selected');
        div.innerHTML = `<input type="checkbox" ${isSel ? 'checked' : ''}> ${c.CountryName}`;
        div.querySelector('input').addEventListener('change', (e) => {
            if (e.target.checked) state.selectedCountries.add(c.CountryName);
            else state.selectedCountries.delete(c.CountryName);
            renderCountryList(); renderChart();
        });
        list.appendChild(div);
    });
}

// --- Analysis & Title ---
function generateAnalysis() {
    const metric = state.yAxis;
    const year = state.year;
    const title = typeof CONFIG.axis[metric].title === 'string' ? CONFIG.axis[metric].title : 'Metric';

    // Aggregates
    let maxVal = -Infinity, minVal = Infinity, total = 0, count = 0;
    let maxCountry = '', minCountry = '';

    const active = state.allCountries.filter(c => state.selectedRegions.has(c.Region));

    active.forEach(c => {
        const v = getValue(c, year, metric);
        if (v !== null) {
            if (v > maxVal) { maxVal = v; maxCountry = c.CountryName; }
            if (v < minVal) { minVal = v; minCountry = c.CountryName; }
            total += v; count++;
        }
    });

    const avg = count ? total / count : 0;
    const fmt = (v) => formatNumber(v, CONFIG.axis[metric].format);

    let analysis = `<b>Snapshot of ${year}:</b> `;

    if (state.chartType === 'scatter') {
        const xTitle = CONFIG.axis[state.xAxis].title;
        analysis += `Viewing <b>${title}</b> vs. <b>${xTitle}</b>. `;
        if (count > 0) analysis += `Range: <b>${fmt(minVal)}</b> (${minCountry}) to <b>${fmt(maxVal)}</b> (${maxCountry}). `;
        if (state.xAxis.includes('GDP') && state.yAxis === 'LifeExpectancy') {
            analysis += ` Wealthier nations generally show higher life expectancy.`;
        }
    } else if (state.chartType === 'map') {
        analysis += `Global Map of <b>${title}</b>. Average: ${fmt(avg)}. Leader: ${maxCountry} (${fmt(maxVal)}).`;
    } else if (state.chartType === 'line') {
        analysis += `Trend of <b>${title}</b>. This metric has generally ${avg > (getValue(state.allCountries[0], 1990, metric) || 0) ? 'improved' : 'changed'} since 1990.`;
    } else {
        analysis += `Top performers in <b>${title}</b>. ${maxCountry} is #1 with ${fmt(maxVal)}.`;
    }

    document.getElementById('analysis-text').innerHTML = analysis;
    return `${title} (${year})`;
}

// --- Custom Tooltips (UPDATED) ---
function initCustomTooltips() {
    const plot = document.getElementById('chart');
    const tooltip = document.getElementById('custom-tooltip');

    plot.on('plotly_hover', (data) => {
        const pt = data.points[0];
        const countryName = pt.customdata || pt.data.name || (pt.text ? pt.text.split('<br>')[0] : null);
        const c = state.dataByCountry[countryName] || state.allCountries.find(x => x.CountryName === countryName);
        if (!c) return;

        // Form full content
        let content = `<div class="tooltip-title">${c.CountryName} (${state.year})</div>`;
        content += `<div class="tooltip-row"><span class="tooltip-label">Region:</span> <span class="tooltip-val">${c.Region}</span></div>`;

        // Show ALL Metrics
        const metricsToShow = ['Population', 'GDP_PC', 'GDP', 'LifeExpectancy', 'Literacy', 'Electricity'];
        metricsToShow.forEach(m => {
            const val = getValue(c, state.year, m);
            if (val !== null) {
                // Highlight active axis metrics
                const isHighlight = (m === state.xAxis && state.chartType === 'scatter') || (m === state.yAxis);
                const valClass = isHighlight ? 'tooltip-val highlight' : 'tooltip-val';
                content += `<div class="tooltip-row">
                    <span class="tooltip-label">${CONFIG.axis[m].title}:</span> 
                    <span class="${valClass}">${formatNumber(val, CONFIG.axis[m].format)}</span>
                </div>`;
            }
        });

        tooltip.innerHTML = content;
        tooltip.classList.remove('hidden');
    });

    plot.on('plotly_unhover', () => { tooltip.classList.add('hidden'); });

    document.addEventListener('mousemove', (e) => {
        if (tooltip.classList.contains('hidden')) return;
        let left = e.pageX + 15, top = e.pageY + 15;
        if (left + 220 > window.innerWidth) left = e.pageX - 235; // Adjust flip
        if (top + 200 > window.innerHeight) top = e.pageY - 220;
        tooltip.style.left = left + 'px';
        tooltip.style.top = top + 'px';
    });
}


// --- Chart Rendering ---
function renderChart(animate = false) {
    const type = state.chartType;
    let data, layout;

    let activeCountries = state.allCountries.filter(c => state.selectedRegions.has(c.Region));
    if (state.selectedCountries.size > 0) {
        activeCountries = state.allCountries.filter(c => state.selectedCountries.has(c.CountryName));
    }

    if (type === 'scatter') ({ data, layout } = getScatterConfig(activeCountries));
    else if (type === 'map') ({ data, layout } = getMapConfig(activeCountries));
    else if (type === 'line') ({ data, layout } = getLineConfig(activeCountries));
    else if (type === 'bar') ({ data, layout } = getBarConfig(activeCountries));
    else if (type === 'multimetric') ({ data, layout } = getMultiMetricConfig(activeCountries));

    layout = { ...CONFIG.layout, ...layout };
    layout.autosize = true;
    layout.transition = animate ? { duration: 500, easing: 'cubic-in-out' } : undefined;
    if (!layout.title) layout.title = {};
    layout.title.text = generateAnalysis();

    // Styling handled in getAxisConfig now
    // if (layout.xaxis) { layout.xaxis.gridcolor = '#2C2C2C'; layout.xaxis.zerolinecolor = '#444'; }
    // if (layout.yaxis) { layout.yaxis.gridcolor = '#2C2C2C'; layout.yaxis.zerolinecolor = '#444'; }

    const config = { responsive: true, displayModeBar: false };

    if (animate && document.getElementById('chart').data && type === 'scatter') {
        Plotly.react('chart', data, layout, config);
    } else {
        Plotly.newPlot('chart', data, layout, config).then(() => initCustomTooltips());
    }
    updateMetrics(activeCountries);

    // UI Updates
    const yLabel = document.querySelector('label[for="yAxisSelect"]');
    const mapToggle = document.getElementById('mapToggleContainer');
    if (type === 'map') {
        yLabel.textContent = "Selected Metric";
        document.getElementById('xAxisSelect').parentElement.style.display = 'none';
        document.getElementById('sizeSelect').parentElement.style.display = 'none';
        if (mapToggle) mapToggle.classList.remove('hidden');
    } else if (type === 'bar' || type === 'line') {
        yLabel.textContent = "Selected Metric";
        document.getElementById('xAxisSelect').parentElement.style.display = 'none';
        document.getElementById('sizeSelect').parentElement.style.display = 'none';
        if (mapToggle) mapToggle.classList.add('hidden');
    } else {
        yLabel.textContent = "Vertical Axis (Y)";
        document.getElementById('xAxisSelect').parentElement.style.display = 'flex';
        document.getElementById('sizeSelect').parentElement.style.display = 'flex';
        if (mapToggle) mapToggle.classList.add('hidden');
    }
}

// --- Chart Configs ---
function getScatterConfig(countries) {
    const traces = [];
    const regions = [...new Set(countries.map(c => c.Region))];
    regions.forEach(region => {
        const regionCountries = countries.filter(c => c.Region === region);
        const x = [], y = [], sizes = [], hovertext = [];
        regionCountries.forEach(c => {
            const xVal = getValue(c, state.year, state.xAxis);
            const yVal = getValue(c, state.year, state.yAxis);
            const sizeVal = getValue(c, state.year, state.sizeAxis);
            if (xVal != null && yVal != null) {
                x.push(xVal); y.push(yVal);
                let s = 8;
                if (state.sizeAxis !== 'Fixed' && sizeVal) {
                    s = Math.sqrt(sizeVal) / (state.sizeAxis === 'Population' ? 500 : 10000);
                    s = Math.max(5, Math.min(s, 50));
                }
                sizes.push(s);
                hovertext.push(c.CountryName);
            }
        });
        if (x.length > 0) {
            traces.push({
                x, y, mode: 'markers', name: region, text: hovertext, customdata: hovertext, hoverinfo: 'none',
                marker: { size: sizes, sizemode: 'diameter', color: CONFIG.colors[region], opacity: 0.8, line: { color: '#0E0E0E', width: 1 } }
            });
        }
    });

    return { data: traces, layout: { xaxis: getAxisConfig(state.xAxis), yaxis: getAxisConfig(state.yAxis), legend: { x: 1, y: 0.5, font: { color: '#AAA' } } } };
}

function getAxisConfig(metric) {
    const axisConfig = { ...CONFIG.axis[metric] };
    const range = state.ranges[metric];

    // Check if range exists and is valid (not Infinity)
    if (range && range.min !== Infinity && range.max !== -Infinity) {
        const padding = 0.1;
        // Don't overwrite if range is already hardcoded (like 0-100 for literacy)
        if (!axisConfig.range) {
            if (axisConfig.type === 'log') {
                // Protect against log(<=0)
                const min = range.min > 0 ? range.min : Math.min(range.max / 100, 1);
                axisConfig.range = [Math.log10(min * (1 - padding)), Math.log10(range.max * (1 + padding))];
            } else {
                axisConfig.range = [range.min * (1 - padding), range.max * (1 + padding)];
            }
        }
    }

    // Styling
    axisConfig.gridcolor = '#2C2C2C';
    axisConfig.zerolinecolor = '#444';
    return axisConfig;
}

function getMapConfig(countries) {
    const z = [], locations = [], text = [];
    const metric = state.yAxis;
    countries.forEach(c => {
        const val = getValue(c, state.year, metric);
        if (val != null) {
            z.push(val); locations.push(c.CountryName);
            text.push(c.CountryName);
        }
    });

    const data = [{
        type: 'choropleth', locationmode: 'country names', locations, z, text, customdata: text,
        hoverinfo: 'none',
        colorscale: 'Viridis', colorbar: { title: CONFIG.axis[metric].title, tickfont: { color: '#CCC' } }
    }];

    return {
        data,
        layout: {
            geo: {
                showframe: false, bgcolor: '#0E0E0E',
                projection: { type: state.mapProjection, rotation: { lon: 10, lat: 10 } },
                showcoastlines: true, coastlinecolor: '#333',
                showland: true, landcolor: '#1A1A1A',
                lakecolor: '#0E0E0E', showocean: true, oceancolor: '#111'
            }
        }
    };
}

function getLineConfig(countries) {
    let target = countries;
    if (state.selectedCountries.size === 0 && target.length > 10) {
        target = target.sort((a, b) => getValue(b, state.year, state.yAxis) - getValue(a, state.year, state.yAxis)).slice(0, 8);
    }
    const traces = target.map(c => {
        const x = [], y = [];
        state.years.forEach(yr => {
            const val = getValue(c, yr, state.yAxis);
            if (val != null) { x.push(yr); y.push(val); }
        });
        return {
            x, y, mode: 'lines+markers', name: c.CountryName, text: c.CountryName, customdata: x.map(() => c.CountryName),
            hoverinfo: 'none',
            line: { color: CONFIG.colors[c.Region], width: 2 }
        };
    });
    return { data: traces, layout: { xaxis: { title: 'Year', gridcolor: '#333' }, yaxis: getAxisConfig(state.yAxis) } };
}

function getBarConfig(countries) {
    const sorted = countries.map(c => ({ name: c.CountryName, val: getValue(c, state.year, state.yAxis), region: c.Region }))
        .filter(d => d.val != null).sort((a, b) => b.val - a.val).slice(0, 15);
    sorted.reverse();
    return {
        data: [{
            type: 'bar', orientation: 'h', x: sorted.map(d => d.val), y: sorted.map(d => d.name),
            text: sorted.map(d => formatNumber(d.val, CONFIG.axis[state.yAxis].format)),
            customdata: sorted.map(d => d.name),
            textposition: 'auto', hoverinfo: 'none',
            marker: { color: sorted.map(d => CONFIG.colors[d.region]) }
        }],
        layout: { xaxis: getAxisConfig(state.yAxis), margin: { l: 150 } }
    };
}

function getMultiMetricConfig(countries) {
    const target = countries.slice(0, 50);
    const dims = ['GDP_PC', 'LifeExpectancy', 'Literacy', 'Electricity'].map(k => ({ label: CONFIG.axis[k].title, values: target.map(c => getValue(c, state.year, k)) }));
    return {
        data: [{ type: 'parcoords', line: { color: target.map(c => getValue(c, state.year, 'GDP_PC')), colorscale: 'Viridis' }, dimensions: dims }],
        layout: { title: "Multi-Metric" }
    };
}

// --- Helpers ---
function getValue(country, year, key) {
    if (!country.Data || !country.Data[year]) return null;
    let v = country.Data[year][key];
    if ((CONFIG.axis[key].type === 'log') && v <= 0) return null;
    return v;
}

function formatNumber(num, type) {
    if (num === null || num === undefined) return 'N/A';
    let suffix = ''; let val = num;
    const opts = { maximumFractionDigits: 2, minimumFractionDigits: 2 };
    if (Math.abs(num) >= 1e12) { val = num / 1e12; suffix = 'T'; }
    else if (Math.abs(num) >= 1e9) { val = num / 1e9; suffix = 'B'; }
    else if (Math.abs(num) >= 1e6) { val = num / 1e6; suffix = 'M'; }
    else if (Math.abs(num) >= 1e3) { val = num / 1e3; suffix = 'k'; }

    if (type === 'currency') return '$' + val.toLocaleString(undefined, opts) + suffix + ' USD';
    if (type === 'percent') return num.toLocaleString(undefined, opts) + '%';
    if (type === 'years') return num.toLocaleString(undefined, opts) + ' Years';
    if (type === 'people') return val.toLocaleString(undefined, opts) + suffix;
    return val.toLocaleString(undefined, opts) + suffix;
}

function updateMetrics(countries) {
    let totalGDP = 0, totalPop = 0;
    let sumLife = 0, countLife = 0;
    let sumLit = 0, countLit = 0;
    let sumGDPPC = 0, countGDPPC = 0;

    countries.forEach(c => {
        const y = state.year;

        const gdp = getValue(c, y, 'GDP');
        const pop = getValue(c, y, 'Population');
        const life = getValue(c, y, 'LifeExpectancy');
        const lit = getValue(c, y, 'Literacy');
        const gdppc = getValue(c, y, 'GDP_PC');

        if (gdp) totalGDP += gdp;
        if (pop) totalPop += pop;
        if (life) { sumLife += life; countLife++; }
        if (lit) { sumLit += lit; countLit++; }
        if (gdppc) { sumGDPPC += gdppc; countGDPPC++; }
    });

    document.getElementById('metricPop').innerText = formatNumber(totalPop, 'people');
    document.getElementById('metricGDP').innerText = formatNumber(totalGDP, 'currency');
    document.getElementById('metricGDPPC').innerText = countGDPPC ? formatNumber(sumGDPPC / countGDPPC, 'currency') : '--';
    document.getElementById('metricLifeExp').innerText = countLife ? formatNumber(sumLife / countLife, 'years') : '--';
    document.getElementById('metricLit').innerText = countLit ? formatNumber(sumLit / countLit, 'percent') : '--';
}

function togglePlay() {
    state.isPlaying = !state.isPlaying;
    document.getElementById('playBtn').textContent = state.isPlaying ? '⏸' : '▶';
    if (state.isPlaying) {
        state.playInterval = setInterval(() => {
            if (state.year >= 2023) state.year = 1990; else state.year += 1;
            document.getElementById('yearSlider').value = state.year;
            document.getElementById('yearVal').textContent = state.year;
            renderChart(true);
        }, 600);
    } else { clearInterval(state.playInterval); }
}

// --- Chatbot ---
function initDraggableChatbot() {
    const el = document.getElementById('chatbot-widget');
    const header = document.getElementById('chat-header');

    let isDragging = false;
    let startX, startY, initLeft, initTop;

    header.addEventListener('mousedown', (e) => {
        isDragging = true;
        startX = e.clientX;
        startY = e.clientY;
        const rect = el.getBoundingClientRect();
        initLeft = rect.left;
        initTop = rect.top;
        el.style.right = 'auto';
        el.style.bottom = 'auto';
        el.style.left = initLeft + 'px';
        el.style.top = initTop + 'px';
        header.style.cursor = 'grabbing';
    });

    document.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        el.style.left = (initLeft + dx) + 'px';
        el.style.top = (initTop + dy) + 'px';
    });

    document.addEventListener('mouseup', () => { isDragging = false; header.style.cursor = 'grab'; });
}

function initChatbot() {
    const chatContainer = document.getElementById('chatbot-widget');
    const header = document.getElementById('chat-header');
    const input = document.getElementById('chat-input');
    const sendBtn = document.getElementById('chat-send');
    const msgArea = document.getElementById('chat-messages');

    let isDrag = false;
    header.addEventListener('mousedown', () => isDrag = false);
    header.addEventListener('mousemove', () => isDrag = true);
    header.addEventListener('click', () => {
        if (!isDrag) {
            chatContainer.classList.toggle('collapsed');
            document.getElementById('chat-toggle').textContent = chatContainer.classList.contains('collapsed') ? '▲' : '▼';
        }
    });

    const addMsg = (text, type) => {
        const div = document.createElement('div');
        div.className = `msg ${type}`;
        div.innerHTML = text;
        msgArea.appendChild(div);
        msgArea.scrollTop = msgArea.scrollHeight;
    };

    const processNLP = (query) => {
        const q = query.toLowerCase();

        let metric = null;
        if (q.includes('gdp') && q.includes('capita')) metric = 'GDP_PC';
        else if (q.includes('gdp')) metric = 'GDP';
        else if (q.includes('life')) metric = 'LifeExpectancy';
        else if (q.includes('literacy')) metric = 'Literacy';
        else if (q.includes('electric')) metric = 'Electricity';
        else if (q.includes('pop')) metric = 'Population';

        let country = null;
        for (const c of state.allCountries) if (q.includes(c.CountryName.toLowerCase())) { country = c; break; }

        const yearMatch = q.match(/\b(19|20)\d{2}\b/);
        const queryYear = yearMatch ? parseInt(yearMatch[0]) : state.year;

        if (q.includes('hello')) return "Hello! I am your advanced AI Data Assistant.";
        if (q.includes('analysis')) return document.getElementById('analysis-text').innerHTML;

        if (country && metric) {
            const val = getValue(country, queryYear, metric);
            if (val == null) return `No data for ${country.CountryName} (${metric}) in ${queryYear}.`;
            return `<b>${country.CountryName} ${queryYear}:</b> ${CONFIG.axis[metric].title} = <b>${formatNumber(val, CONFIG.axis[metric].format)}</b>`;
        }

        if (country) {
            return `<b>${country.CountryName} (${queryYear})</b>:<br>` +
                `• GDP per Cap: ${formatNumber(getValue(country, queryYear, 'GDP_PC'), 'currency')}<br>` +
                `• Total GDP: ${formatNumber(getValue(country, queryYear, 'GDP'), 'currency')}<br>` +
                `• Life Exp: ${formatNumber(getValue(country, queryYear, 'LifeExpectancy'), 'years')}<br>` +
                `• Pop: ${formatNumber(getValue(country, queryYear, 'Population'), 'people')}`;
        }

        return "I can answer questions like 'GDP of China' or 'Analysis'.";
    };

    const handleQuery = () => {
        const query = input.value.trim();
        if (!query) return;
        addMsg(query, 'user');
        input.value = '';
        setTimeout(() => addMsg(processNLP(query), 'bot'), 500);
    };

    sendBtn.addEventListener('click', handleQuery);
    input.addEventListener('keypress', (e) => { if (e.key === 'Enter') handleQuery(); });
}

// --- Story Mode ---
const STORY_CHAPTERS = [
    {
        title: "The Price of Life",
        text: "The relationship between wealth and health is arguably the most fundamental in development economics. In this chart, each bubble is a country. Notice the steep curve on the left: for the poorest nations, even increasing GDP per capita to $5k results in massive gains in life expectancy (from 50 to 70 years). However, diminishing returns set in for wealthier nations.",
        year: 2023, xAxis: 'GDP_PC', yAxis: 'LifeExpectancy', chartType: 'scatter', highlight: []
    },
    {
        title: "The Energy Threshold",
        text: "Here we compare GDP per Capita against Access to Electricity. Observe the sharp 'L-shape' effect. Once a country surpasses roughly $5,000 per capita, electricity access almost universally hits 100%. Below this line, lack of power is a primary bottleneck.",
        year: 2020, xAxis: 'GDP_PC', yAxis: 'Electricity', chartType: 'scatter', highlight: []
    },
    {
        title: "Pockets of Illiteracy",
        text: "Education is unequally distributed. This 3D globe visualizes Literacy Rates. Spin the world to Africa and South Asia. These 'knowledge gaps' often correlate perfectly with the 'health gaps' seen earlier.",
        year: 2020, yAxis: 'Literacy', chartType: 'map', highlight: []
    },
    {
        title: "The Rise of Giants (Total GDP)",
        text: "The global balance of power is shifting. This line chart traces the TOTAL GDP of the world's economic giants. Watch the red line (China)—its meteoric rise since the 1990s is unprecedented. Challenge: Compare this with the GDP per Capita view to see the difference between 'Economic Size' and 'Individual Wealth'.",
        year: 2023, yAxis: 'GDP', chartType: 'line', highlight: ['China', 'United States', 'Japan', 'Germany', 'India']
    },
    {
        title: "Conclusion: The Big Picture",
        text: "The world is getting wealthier, healthier, and more educated, but progress is uneven. Use the dashboard to explore these relationships yourself. Toggle the 'Play' button to watch history unfold, or use the Data Assistant to ask specific questions.",
        year: 2023, xAxis: 'GDP_PC', yAxis: 'LifeExpectancy', chartType: 'scatter', highlight: []
    }
];

let currentChapter = 0;
function initStoryMode() {
    const prevBtn = document.getElementById('story-prev');
    const nextBtn = document.getElementById('story-next');
    const exitBtn = document.getElementById('story-exit');
    const storyBtn = document.getElementById('storyBtn');

    if (storyBtn) storyBtn.addEventListener('click', startStory);

    prevBtn.addEventListener('click', () => { if (currentChapter > 0) { currentChapter--; updateStoryStep(); } });
    nextBtn.addEventListener('click', () => { if (currentChapter < STORY_CHAPTERS.length - 1) { currentChapter++; updateStoryStep(); } else { exitStory(); } });
    exitBtn.addEventListener('click', exitStory);
}

function startStory() {
    document.getElementById('landing-page').style.display = 'none';
    document.getElementById('dashboard-app').style.display = 'flex';
    document.body.classList.add('story-mode');
    document.getElementById('story-overlay').classList.remove('hidden');
    currentChapter = 0;
    updateStoryStep();
}

function exitStory() {
    document.body.classList.remove('story-mode');
    document.getElementById('story-overlay').classList.add('hidden');
}

function updateStoryStep() {
    const chapter = STORY_CHAPTERS[currentChapter];
    document.getElementById('story-title').textContent = chapter.title;
    document.getElementById('story-text').textContent = chapter.text;
    document.getElementById('story-progress').textContent = `${currentChapter + 1} / ${STORY_CHAPTERS.length}`;
    document.getElementById('story-prev').disabled = currentChapter === 0;
    document.getElementById('story-next').textContent = currentChapter === STORY_CHAPTERS.length - 1 ? 'Finish' : 'Next →';

    state.year = chapter.year;
    state.chartType = chapter.chartType;
    if (chapter.xAxis) state.xAxis = chapter.xAxis;
    if (chapter.yAxis) state.yAxis = chapter.yAxis;
    state.selectedCountries.clear();
    state.selectedRegions.clear();

    if (chapter.highlight && chapter.highlight.length > 0) chapter.highlight.forEach(c => state.selectedCountries.add(c));
    else state.allCountries.forEach(c => { if (c.Region) state.selectedRegions.add(c.Region); });

    renderChart();
}
