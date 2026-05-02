/**
 * QA Documentation Recorder - Popup Script
 * 
 * Handles UI interactions for the extension popup,
 * communicates with background script, and updates status.
 */

// DOM Elements
const toggleButton = document.getElementById('toggleButton');
const exportButton = document.getElementById('exportButton');
const statusText = document.getElementById('statusText');
const statusIndicator = document.getElementById('statusIndicator');
const sessionIdElement = document.getElementById('sessionId');
const stepCountElement = document.getElementById('stepCount');
const messageElement = document.getElementById('message');

// State
let isRecording = false;

/**
 * Send message to background script and get response
 */
async function sendMessage(message) {
  try {
    const response = await chrome.runtime.sendMessage(message);
    return response;
  } catch (error) {
    console.error('Failed to send message:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Show a message to the user
 */
function showMessage(text, type = 'info') {
  messageElement.textContent = text;
  messageElement.className = `message ${type}`;
  
  // Auto-hide after 3 seconds
  setTimeout(() => {
    messageElement.className = 'message';
  }, 3000);
}

/**
 * Update UI based on recording state
 */
function updateUI(state) {
  isRecording = state.isRecording;
  
  // Update status indicator
  if (isRecording) {
    statusIndicator.className = 'status-indicator recording';
    statusText.textContent = 'Recording';
    toggleButton.textContent = 'Stop Recording';
    toggleButton.className = 'button button-danger';
    exportButton.disabled = false;
  } else {
    statusIndicator.className = 'status-indicator stopped';
    statusText.textContent = 'Stopped';
    toggleButton.textContent = 'Start Recording';
    toggleButton.className = 'button button-primary';
    exportButton.disabled = state.stepCount === 0;
  }
  
  // Update session info
  sessionIdElement.textContent = state.sessionId || '-';
  stepCountElement.textContent = state.stepCount || 0;
}

/**
 * Refresh status from background
 */
async function refreshStatus() {
  const response = await sendMessage({ action: 'getStatus' });
  if (response.success) {
    updateUI(response);
  }
}

/**
 * Toggle recording state
 */
async function handleToggle() {
  toggleButton.disabled = true;
  
  const response = await sendMessage({ action: 'toggleRecording' });
  
  if (response.success) {
    updateUI(response);
    showMessage(response.message, 'success');
  } else {
    showMessage(response.message || 'Failed to toggle recording', 'error');
  }
  
  toggleButton.disabled = false;
}

/**
 * Export session as JSON
 */
async function handleExport() {
  exportButton.disabled = true;
  
  const response = await sendMessage({ action: 'exportSession' });
  
  if (response.success) {
    showMessage(response.message, 'success');
    // Refresh to show updated state
    await refreshStatus();
  } else {
    showMessage(response.message || 'Failed to export session', 'error');
  }
  
  exportButton.disabled = false;
}

/**
 * Initialize popup
 */
async function init() {
  // Load current status
  await refreshStatus();
  
  // Set up event listeners
  toggleButton.addEventListener('click', handleToggle);
  exportButton.addEventListener('click', handleExport);
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
