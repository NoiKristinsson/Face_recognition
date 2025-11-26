const startButton = document.getElementById('startCamera');
const freezeButton = document.getElementById('freezeFrame');
const retakeButton = document.getElementById('retake');
const sendButton = document.getElementById('sendApi');
const statusEl = document.getElementById('status');
const similarityEl = document.getElementById('similarity');
const video = document.getElementById('camera');
const snapshot = document.getElementById('snapshot');
const snapshotWrapper = document.getElementById('snapshotWrapper');
const cameraWrapper = document.getElementById('cameraWrapper');
const overlay = document.getElementById('overlay');

const selections = {
  source: document.querySelector('[data-selection="source"]'),
  target: document.querySelector('[data-selection="target"]'),
};

let mediaStream = null;
let isFrozen = false;
let dragState = null;

function setStatus(message, type = 'info') {
  statusEl.textContent = message;
  statusEl.className = type === 'error' ? 'alert' : type === 'success' ? 'success' : '';
}

async function startCamera() {
  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({ video: true });
    video.srcObject = mediaStream;
    freezeButton.disabled = false;
    setStatus('Camera started.');
  } catch (error) {
    console.error(error);
    setStatus('Unable to access the camera. Please allow permissions.', 'error');
  }
}

function freezeFrame() {
  if (!mediaStream) return;
  const trackSettings = mediaStream.getVideoTracks()[0].getSettings();
  const width = trackSettings.width || video.videoWidth;
  const height = trackSettings.height || video.videoHeight;

  snapshot.width = width;
  snapshot.height = height;
  const ctx = snapshot.getContext('2d');
  ctx.drawImage(video, 0, 0, width, height);

  cameraWrapper.hidden = true;
  snapshotWrapper.hidden = false;
  isFrozen = true;
  retakeButton.disabled = false;
  sendButton.disabled = false;
  setStatus('Frame frozen. Drag the squares to select faces.');

  resetSelections(width, height);
}

function resetSelections(width, height) {
  const padding = 30;
  const size = Math.min(180, Math.floor(Math.min(width, height) / 3));
  const positions = [
    { x: padding, y: padding },
    { x: width - size - padding, y: height - size - padding },
  ];
  ['source', 'target'].forEach((key, index) => {
    const el = selections[key];
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.style.left = `${positions[index].x}px`;
    el.style.top = `${positions[index].y}px`;
  });
}

function retake() {
  snapshotWrapper.hidden = true;
  cameraWrapper.hidden = false;
  isFrozen = false;
  sendButton.disabled = true;
  retakeButton.disabled = true;
  setStatus('Live camera view.');
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function onPointerDown(event) {
  const target = event.target.closest('.selection');
  if (!target || !isFrozen) return;
  const rect = snapshot.getBoundingClientRect();
  const selRect = target.getBoundingClientRect();
  dragState = {
    key: target.dataset.selection,
    offsetX: event.clientX - selRect.left,
    offsetY: event.clientY - selRect.top,
    containerRect: rect,
    selectionRect: selRect,
  };
  target.setPointerCapture(event.pointerId);
}

function onPointerMove(event) {
  if (!dragState) return;
  event.preventDefault();
  const { containerRect, offsetX, offsetY, key, selectionRect } = dragState;
  const el = selections[key];
  const width = selectionRect.width;
  const height = selectionRect.height;
  const newLeft = clamp(event.clientX - containerRect.left - offsetX, 0, containerRect.width - width);
  const newTop = clamp(event.clientY - containerRect.top - offsetY, 0, containerRect.height - height);
  el.style.left = `${newLeft}px`;
  el.style.top = `${newTop}px`;
}

function onPointerUp(event) {
  if (!dragState) return;
  const el = selections[dragState.key];
  el.releasePointerCapture(event.pointerId);
  dragState = null;
}

function dataUrlToFile(dataUrl, filename) {
  const arr = dataUrl.split(',');
  const mimeMatch = arr[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  return new File([u8arr], filename, { type: mime });
}

function cropSelection(key) {
  const el = selections[key];
  const canvasRect = snapshot.getBoundingClientRect();
  const scaleX = snapshot.width / canvasRect.width;
  const scaleY = snapshot.height / canvasRect.height;

  const left = parseFloat(el.style.left || '0');
  const top = parseFloat(el.style.top || '0');
  const size = parseFloat(el.style.width || '180');

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = size * scaleX;
  cropCanvas.height = size * scaleY;
  const ctx = cropCanvas.getContext('2d');
  ctx.drawImage(
    snapshot,
    left * scaleX,
    top * scaleY,
    size * scaleX,
    size * scaleY,
    0,
    0,
    size * scaleX,
    size * scaleY,
  );

  return cropCanvas.toDataURL('image/png');
}

async function sendToApi() {
  if (!isFrozen) {
    setStatus('Freeze a frame before sending.', 'error');
    return;
  }

  setStatus('Preparing images...');
  sendButton.disabled = true;
  similarityEl.textContent = 'Sending...';

  const sourceDataUrl = cropSelection('source');
  const targetDataUrl = cropSelection('target');
  const formData = new FormData();
  formData.append('source_image', dataUrlToFile(sourceDataUrl, 'source.png'));
  formData.append('target_image', dataUrlToFile(targetDataUrl, 'target.png'));

  try {
    const response = await fetch('http://localhost:8000/api/v1/verification/verify?face_plugins=landmarks, gender, age, pose', {
      method: 'POST',
      headers: {
        'x-api-key': '00000000-0000-0000-0000-000000000004',
      },
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`Request failed with status ${response.status}`);
    }

    const json = await response.json();
    const similarity = json?.result?.[0]?.face_matches?.[0]?.similarity;
    if (typeof similarity === 'number') {
      similarityEl.textContent = similarity.toFixed(5);
      similarityEl.className = 'success';
      setStatus('Similarity received.');
    } else {
      similarityEl.textContent = 'No similarity found in response.';
      similarityEl.className = 'alert';
      setStatus('Response did not include similarity.', 'error');
    }
  } catch (error) {
    console.error(error);
    similarityEl.textContent = 'Error sending request';
    similarityEl.className = 'alert';
    setStatus(error.message || 'Failed to send request.', 'error');
  } finally {
    sendButton.disabled = false;
  }
}

function attachDragHandlers() {
  overlay.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
}

function init() {
  attachDragHandlers();
  setStatus('Click "Start camera" to begin.');
}

startButton.addEventListener('click', startCamera);
freezeButton.addEventListener('click', freezeFrame);
retakeButton.addEventListener('click', retake);
sendButton.addEventListener('click', sendToApi);

init();
