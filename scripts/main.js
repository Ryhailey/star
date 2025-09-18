const canvas = document.getElementById('starCanvas');
const ctx = canvas.getContext('2d');
const magnitudeRange = document.getElementById('magnitudeRange');
const magnitudeValue = document.getElementById('magnitudeValue');
const starCountEl = document.getElementById('starCount');
const tooltip = document.getElementById('tooltip');
const searchForm = document.getElementById('searchForm');
const searchInput = document.getElementById('searchInput');
const searchFeedback = document.getElementById('searchFeedback');
const starNamesList = document.getElementById('starNames');
const resetButton = document.getElementById('resetView');

const infoCard = document.getElementById('infoContent');
const factList = infoCard.querySelector('.fact-list');
const otherNamesRow = infoCard.querySelector('.alternate-row');
const infoName = document.getElementById('infoName');
const infoConstellation = document.getElementById('infoConstellation');
const infoRA = document.getElementById('infoRA');
const infoDec = document.getElementById('infoDec');
const infoMag = document.getElementById('infoMag');
const infoDistance = document.getElementById('infoDistance');
const infoSpectral = document.getElementById('infoSpectral');
const infoOther = document.getElementById('infoOther');

const map = { width: 360, height: 180 };
const state = {
  stars: [],
  filteredStars: [],
  magnitudeLimit: parseFloat(magnitudeRange.value),
  zoom: 1,
  panX: 0,
  panY: 0,
  hoveredStar: null,
  selectedStar: null,
  starPositions: [],
  pixelRatio: window.devicePixelRatio || 1,
  viewportWidth: 0,
  viewportHeight: 0
};

const pointerState = {
  isDown: false,
  moved: false,
  lastX: 0,
  lastY: 0
};

init();

async function init() {
  attachEvents();
  resizeCanvas();
  await loadStars();
}

function attachEvents() {
  window.addEventListener('resize', () => {
    resizeCanvas();
    draw();
  });

  magnitudeRange.addEventListener('input', () => {
    const limit = parseFloat(magnitudeRange.value);
    updateMagnitude(limit);
  });

  searchInput.addEventListener('input', () => {
    searchFeedback.textContent = '';
  });

  searchForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const query = searchInput.value.trim();
    if (!query) {
      searchFeedback.textContent = 'Enter a star name to search.';
      return;
    }

    const star = findStar(query);
    if (star) {
      selectStar(star, { focus: true });
      searchFeedback.textContent = `Centered on ${star.name}.`;
      searchInput.value = star.name;
    } else {
      searchFeedback.textContent = `No star named "${query}" in this catalog.`;
    }
  });

  resetButton.addEventListener('click', () => {
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
    draw();
  });

  canvas.addEventListener('mousedown', (event) => {
    pointerState.isDown = true;
    pointerState.lastX = event.clientX;
    pointerState.lastY = event.clientY;
    pointerState.moved = false;
    canvas.classList.add('panning');
    hideTooltip();
  });

  canvas.addEventListener('mousemove', (event) => {
    if (pointerState.isDown) {
      return;
    }
    handleHover(event);
  });

  canvas.addEventListener('mouseleave', () => {
    if (!pointerState.isDown) {
      clearHover();
    }
  });

  canvas.addEventListener('click', () => {
    if (pointerState.moved) {
      pointerState.moved = false;
      return;
    }
    if (state.hoveredStar) {
      selectStar(state.hoveredStar, { focus: false });
      searchFeedback.textContent = `${state.hoveredStar.name} selected.`;
    }
  });

  window.addEventListener('mouseup', () => {
    if (pointerState.isDown) {
      pointerState.isDown = false;
      canvas.classList.remove('panning');
      setTimeout(() => {
        pointerState.moved = false;
      }, 0);
    }
  });

  window.addEventListener('mousemove', (event) => {
    if (!pointerState.isDown) {
      return;
    }
    const dx = event.clientX - pointerState.lastX;
    const dy = event.clientY - pointerState.lastY;
    if (!pointerState.moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
      pointerState.moved = true;
    }
    pointerState.lastX = event.clientX;
    pointerState.lastY = event.clientY;
    state.panX += dx;
    state.panY += dy;
    hideTooltip();
    draw();
  });

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    if (!state.viewportWidth || !state.viewportHeight) {
      return;
    }
    const scaleFactor = Math.exp(-event.deltaY * 0.0015);
    const newZoom = clamp(state.zoom * scaleFactor, 0.55, 8);
    const { x, y } = getCanvasCoordinates(event);
    const mapPointBefore = screenToMap(x, y);

    state.zoom = newZoom;

    const newScreen = mapToScreen(mapPointBefore.mapX, mapPointBefore.mapY);
    state.panX += x - newScreen.x;
    state.panY += y - newScreen.y;

    hideTooltip();
    draw();
  }, { passive: false });
}

async function loadStars() {
  try {
    const response = await fetch('data/stars.json');
    if (!response.ok) {
      throw new Error(`Failed to load star catalog (status ${response.status})`);
    }
    const stars = await response.json();
    state.stars = stars;
    populateStarSuggestions(stars);
    updateMagnitude(state.magnitudeLimit);
  } catch (error) {
    console.error(error);
    searchFeedback.textContent = 'Unable to load star data.';
  }
}

function populateStarSuggestions(stars) {
  const uniqueNames = new Set();
  starNamesList.innerHTML = '';

  const addOption = (label) => {
    if (!uniqueNames.has(label)) {
      const option = document.createElement('option');
      option.value = label;
      starNamesList.appendChild(option);
      uniqueNames.add(label);
    }
  };

  [...stars]
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach((star) => {
      addOption(star.name);
      (star.otherNames || []).forEach(addOption);
    });
}

function updateMagnitude(limit) {
  state.magnitudeLimit = clamp(limit, -1.5, 6);
  magnitudeRange.value = state.magnitudeLimit;
  magnitudeValue.textContent = state.magnitudeLimit.toFixed(1);
  updateFilteredStars();
}

function updateFilteredStars() {
  if (!state.stars.length) {
    state.filteredStars = [];
    starCountEl.textContent = '0';
    draw();
    return;
  }

  state.filteredStars = state.stars.filter((star) => star.magnitude <= state.magnitudeLimit);
  starCountEl.textContent = state.filteredStars.length.toString();
  draw();
}

function draw() {
  if (!ctx) {
    return;
  }
  const ratio = state.pixelRatio || 1;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const width = state.viewportWidth;
  const height = state.viewportHeight;
  if (!width || !height) {
    return;
  }

  ctx.clearRect(0, 0, width, height);

  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, '#020b1d');
  gradient.addColorStop(1, '#041129');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  drawGrid();
  drawStars();
  drawHighlights();
}

function drawGrid() {
  const width = state.viewportWidth;
  const height = state.viewportHeight;
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.font = '12px "Inter", "Segoe UI", sans-serif';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'center';

  for (let ra = 0; ra < 360; ra += 30) {
    const mapX = (1 - ra / 360) * map.width;
    const top = mapToScreen(mapX, 0);
    const bottom = mapToScreen(mapX, map.height);

    if (lineInView(top.x, bottom.x, width)) {
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(bottom.x, bottom.y);
      ctx.stroke();

      const hours = Math.round(ra / 15) % 24;
      const labelY = Math.min(Math.max(top.y + 4, 8), height - 20);
      ctx.fillText(`${hours.toString().padStart(2, '0')}h`, top.x, labelY);
    }
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  for (let dec = -60; dec <= 60; dec += 30) {
    const mapY = (0.5 - dec / 180) * map.height;
    const start = mapToScreen(0, mapY);
    const end = mapToScreen(map.width, mapY);

    if (lineInView(start.y, end.y, height)) {
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();

      const label = `${dec >= 0 ? '+' : ''}${dec}°`;
      const labelX = Math.min(Math.max(end.x + 6, 8), width - 40);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.fillText(label, labelX, end.y);
    }
  }

  ctx.restore();
}

function drawStars() {
  state.starPositions = [];
  const starsToDraw = [...state.filteredStars].sort((a, b) => a.magnitude - b.magnitude);
  starsToDraw.forEach((star) => {
    const { mapX, mapY } = projectStar(star);
    const { x, y } = mapToScreen(mapX, mapY);
    const radius = magnitudeToRadius(star.magnitude) * Math.pow(state.zoom, 0.25);
    const fillStyle = spectralColor(star.spectralType);
    const alpha = Math.min(1, 0.35 + (6 - star.magnitude) * 0.12);

    ctx.save();
    ctx.beginPath();
    ctx.fillStyle = fillStyle;
    ctx.globalAlpha = alpha;
    ctx.shadowColor = `${fillStyle}55`;
    ctx.shadowBlur = Math.max(4, radius * 2.5);
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    state.starPositions.push({ star, x, y, radius });
  });
}
function drawHighlights() {
  const highlight = (target, color, lineWidth, extraRadius) => {
    const point = state.starPositions.find((entry) => entry.star === target);
    if (!point) {
      return;
    }
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.arc(point.x, point.y, point.radius + extraRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };

  if (state.selectedStar) {
    highlight(state.selectedStar, 'rgba(63, 167, 255, 0.9)', 1.8, 6);
  }

  if (state.hoveredStar && state.hoveredStar !== state.selectedStar) {
    highlight(state.hoveredStar, 'rgba(255, 255, 255, 0.8)', 1.2, 4);
  }
}

function handleHover(event) {
  const { x, y } = getCanvasCoordinates(event);
  const hovered = findStarAtPoint(x, y);

  if (hovered) {
    showTooltip(hovered.star, x, y);
    if (state.hoveredStar !== hovered.star) {
      state.hoveredStar = hovered.star;
      draw();
    }
  } else {
    if (state.hoveredStar) {
      state.hoveredStar = null;
      draw();
    }
    hideTooltip();
  }
}

function clearHover() {
  if (state.hoveredStar) {
    state.hoveredStar = null;
    draw();
  }
  hideTooltip();
}

function findStarAtPoint(x, y) {
  const threshold = 12;
  for (let i = state.starPositions.length - 1; i >= 0; i -= 1) {
    const entry = state.starPositions[i];
    const dx = entry.x - x;
    const dy = entry.y - y;
    const radius = Math.max(entry.radius + 4, threshold * 0.35);
    if (dx * dx + dy * dy <= radius * radius) {
      return entry;
    }
  }
  return null;
}

function showTooltip(star, pointerX, pointerY) {
  tooltip.innerHTML = `<strong>${star.name}</strong>Mag ${star.magnitude.toFixed(2)} • ${star.constellation}`;
  tooltip.style.left = `${pointerX}px`;
  tooltip.style.top = `${pointerY}px`;
  tooltip.classList.remove('hidden');
}

function hideTooltip() {
  tooltip.classList.add('hidden');
}

function selectStar(star, { focus } = { focus: true }) {
  if (!star) {
    return;
  }

  if (star.magnitude > state.magnitudeLimit) {
    const adjusted = Math.min(6, Math.round((star.magnitude + 0.2) * 10) / 10);
    updateMagnitude(adjusted);
  } else {
    updateFilteredStars();
  }

  state.selectedStar = star;
  updateSelectionInfo(star);

  if (focus) {
    centerOnStar(star);
    state.hoveredStar = null;
    hideTooltip();
  }

  draw();
}

function centerOnStar(star) {
  const { mapX, mapY } = projectStar(star);
  const screen = mapToScreen(mapX, mapY);
  state.panX += (state.viewportWidth / 2) - screen.x;
  state.panY += (state.viewportHeight / 2) - screen.y;
}

function updateSelectionInfo(star) {
  if (!star) {
    factList.classList.add('hidden');
    infoCard.querySelector('p').textContent = 'Select or search for a star to see its properties.';
    otherNamesRow.classList.add('hidden');
    return;
  }

  infoCard.querySelector('p').textContent = '';
  factList.classList.remove('hidden');
  infoName.textContent = star.name;
  infoConstellation.textContent = star.constellation;
  infoRA.textContent = formatRA(star.rightAscension);
  infoDec.textContent = formatDec(star.declination);
  infoMag.textContent = star.magnitude.toFixed(2);
  infoDistance.textContent = formatDistance(star.distance);
  infoSpectral.textContent = star.spectralType;

  if (star.otherNames && star.otherNames.length) {
    infoOther.textContent = star.otherNames.join(', ');
    otherNamesRow.classList.remove('hidden');
  } else {
    infoOther.textContent = '';
    otherNamesRow.classList.add('hidden');
  }
}

function findStar(query) {
  const normalized = query.toLowerCase();
  return state.stars.find((star) => {
    if (star.name.toLowerCase() === normalized) {
      return true;
    }
    return (star.otherNames || []).some((alt) => alt.toLowerCase() === normalized);
  }) || state.stars.find((star) => {
    if (star.name.toLowerCase().includes(normalized)) {
      return true;
    }
    return (star.otherNames || []).some((alt) => alt.toLowerCase().includes(normalized));
  });
}

function projectStar(star) {
  const ra = ((star.rightAscension % 360) + 360) % 360;
  const dec = star.declination;
  const mapX = (1 - ra / 360) * map.width;
  const mapY = (0.5 - dec / 180) * map.height;
  return { mapX, mapY };
}

function mapToScreen(mapX, mapY) {
  const scale = getScale();
  return {
    x: (mapX - map.width / 2) * scale + state.viewportWidth / 2 + state.panX,
    y: (mapY - map.height / 2) * scale + state.viewportHeight / 2 + state.panY
  };
}

function screenToMap(x, y) {
  const scale = getScale();
  return {
    mapX: (x - state.viewportWidth / 2 - state.panX) / scale + map.width / 2,
    mapY: (y - state.viewportHeight / 2 - state.panY) / scale + map.height / 2
  };
}

function getScale() {
  if (!state.viewportWidth || !state.viewportHeight) {
    return 1;
  }
  const scaleX = state.viewportWidth / map.width;
  const scaleY = state.viewportHeight / map.height;
  return Math.min(scaleX, scaleY) * state.zoom;
}

function magnitudeToRadius(magnitude) {
  const brightness = Math.max(0.1, 6 - magnitude);
  return 1.4 + brightness * 0.45;
}

function spectralColor(type) {
  if (!type) {
    return '#d9e1ff';
  }
  const key = type.trim().charAt(0).toUpperCase();
  switch (key) {
    case 'O':
      return '#9bbcff';
    case 'B':
      return '#a7b9ff';
    case 'A':
      return '#cbd7ff';
    case 'F':
      return '#f8f4ff';
    case 'G':
      return '#fff5e1';
    case 'K':
      return '#ffd8a1';
    case 'M':
      return '#ffb47e';
    default:
      return '#e1e8ff';
  }
}

function formatRA(raDegrees) {
  const totalHours = (((raDegrees % 360) + 360) % 360) / 15;
  const hours = Math.floor(totalHours);
  const minutesFloat = (totalHours - hours) * 60;
  const minutes = Math.floor(minutesFloat);
  const seconds = (minutesFloat - minutes) * 60;
  return `${hours.toString().padStart(2, '0')}h ${minutes.toString().padStart(2, '0')}m ${seconds.toFixed(1).padStart(4, '0')}s`;
}

function formatDec(decDegrees) {
  const sign = decDegrees >= 0 ? '+' : '-';
  const abs = Math.abs(decDegrees);
  const degrees = Math.floor(abs);
  const minutesFloat = (abs - degrees) * 60;
  const minutes = Math.floor(minutesFloat);
  const seconds = Math.round((minutesFloat - minutes) * 60);
  return `${sign}${degrees.toString().padStart(2, '0')}° ${minutes.toString().padStart(2, '0')}′ ${seconds.toString().padStart(2, '0')}″`;
}

function formatDistance(distance) {
  if (distance >= 1000) {
    return `${(distance / 1000).toFixed(1)} kly`;
  }
  if (distance >= 100) {
    return `${Math.round(distance)} ly`;
  }
  if (distance >= 20) {
    return `${distance.toFixed(0)} ly`;
  }
  return `${distance.toFixed(1)} ly`;
}

function getCanvasCoordinates(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top
  };
}

function resizeCanvas() {
  const wrapper = canvas.parentElement;
  if (!wrapper) {
    return;
  }
  const rect = wrapper.getBoundingClientRect();
  state.viewportWidth = Math.max(1, Math.floor(rect.width));
  state.viewportHeight = Math.max(1, Math.floor(rect.height));
  state.pixelRatio = window.devicePixelRatio || 1;
  canvas.width = state.viewportWidth * state.pixelRatio;
  canvas.height = state.viewportHeight * state.pixelRatio;
  canvas.style.width = `${state.viewportWidth}px`;
  canvas.style.height = `${state.viewportHeight}px`;
  ctx.setTransform(state.pixelRatio, 0, 0, state.pixelRatio, 0, 0);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function lineInView(start, end, size) {
  const min = Math.min(start, end);
  const max = Math.max(start, end);
  return max >= -40 && min <= size + 40;
}
