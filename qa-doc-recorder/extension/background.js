/**
 * QA Documentation Recorder - Background Service Worker
 * 
 * Manages recording state, session storage, screenshot capture,
 * and communication between popup and content scripts.
 */

// Recording state management
let isRecording = false;
let sessionId = null;
let sessionSteps = [];

// Initialize session ID when extension loads
chrome.runtime.onInstalled.addListener(() => {
  console.log('QA Documentation Recorder installed');
});

/**
 * Generate a unique session ID based on timestamp
 */
function generateSessionId() {
  const now = new Date();
  return `session_${now.toISOString().replace(/[:.]/g, '-')}`;
}

/**
 * Get current timestamp in ISO format
 */
function getTimestamp() {
  return new Date().toISOString();
}

/**
 * Format timestamp for display
 */
function formatTimestamp(isoString) {
  const date = new Date(isoString);
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

/**
 * Save current session to chrome.storage.local
 */
async function saveSession() {
  if (!sessionId || sessionSteps.length === 0) return;
  
  const sessionData = {
    id: sessionId,
    createdAt: sessionSteps[0]?.timestamp || getTimestamp(),
    updatedAt: getTimestamp(),
    steps: sessionSteps,
    stepCount: sessionSteps.length
  };
  
  await chrome.storage.local.set({ 
    currentSession: sessionData,
    isRecording: isRecording
  });
  
  return sessionData;
}

/**
 * Load session from storage
 */
async function loadSession() {
  const result = await chrome.storage.local.get(['currentSession', 'isRecording']);
  if (result.currentSession) {
    sessionId = result.currentSession.id;
    sessionSteps = result.currentSession.steps || [];
    isRecording = result.isRecording || false;
  }
  return { sessionId, sessionSteps, isRecording };
}

/**
 * Capture screenshot of the visible tab
 */
async function captureScreenshot(tabId) {
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(null, {
      format: 'png',
      quality: 90
    });
    return dataUrl;
  } catch (error) {
    console.error('Screenshot capture failed:', error);
    return null;
  }
}

/**
 * Send message to content script in the active tab
 */
async function sendMessageToContent(message) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) return null;
    
    const response = await chrome.tabs.sendMessage(tab.id, message);
    return response;
  } catch (error) {
    console.error('Failed to send message to content script:', error);
    return null;
  }
}

/**
 * Build step object from content script data
 */
function buildStepObject(contentData, screenshotData, stepType) {
  return {
    id: `step_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    type: stepType,
    action: contentData?.action || 'Unknown action',
    section: contentData?.section || 'General',
    elementInfo: contentData?.elementInfo || {},
    url: contentData?.url || '',
    pageTitle: contentData?.pageTitle || '',
    screenshot: screenshotData,
    timestamp: getTimestamp(),
    formattedTime: formatTimestamp(getTimestamp())
  };
}

/**
 * Handle capture step command (Ctrl+Shift+S)
 */
async function handleCaptureStep() {
  if (!isRecording) {
    return { success: false, message: 'Recording not started' };
  }
  
  // Get DOM context from content script
  const contentData = await sendMessageToContent({ 
    action: 'getDomContext',
    stepType: 'action'
  });
  
  // Capture screenshot
  const screenshot = await captureScreenshot();
  
  // Build and store step
  const step = buildStepObject(contentData, screenshot, 'action');
  sessionSteps.push(step);
  
  // Save to storage
  await saveSession();
  
  return { 
    success: true, 
    message: `Step captured: ${step.action}`,
    stepId: step.id,
    stepNumber: sessionSteps.length
  };
}

/**
 * Handle verification point command (Ctrl+Shift+V)
 */
async function handleVerificationPoint() {
  if (!isRecording) {
    return { success: false, message: 'Recording not started' };
  }
  
  // Get DOM context from content script
  const contentData = await sendMessageToContent({ 
    action: 'getDomContext',
    stepType: 'verification'
  });
  
  // Capture screenshot
  const screenshot = await captureScreenshot();
  
  // Build verification step
  const step = buildStepObject(contentData, screenshot, 'verification');
  step.expectedState = contentData?.expectedState || 'visible';
  sessionSteps.push(step);
  
  // Save to storage
  await saveSession();
  
  return { 
    success: true, 
    message: `Verification captured: ${step.action}`,
    stepId: step.id,
    stepNumber: sessionSteps.length
  };
}

/**
 * Export session as JSON file
 */
async function exportSession() {
  if (sessionSteps.length === 0) {
    return { success: false, message: 'No steps to export' };
  }
  
  const sessionData = {
    id: sessionId,
    exportDate: getTimestamp(),
    metadata: {
      totalSteps: sessionSteps.length,
      actionSteps: sessionSteps.filter(s => s.type === 'action').length,
      verificationSteps: sessionSteps.filter(s => s.type === 'verification').length
    },
    steps: sessionSteps.map((step, index) => ({
      stepNumber: index + 1,
      ...step
    }))
  };
  
  const jsonString = JSON.stringify(sessionData, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  
  // Download the file
  const filename = `test_session_${sessionId.replace('session_', '')}.json`;
  
  await chrome.downloads.download({
    url: url,
    filename: filename,
    saveAs: false
  });
  
  // Clean up object URL
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  
  return { 
    success: true, 
    message: `Exported ${sessionSteps.length} steps to ${filename}`,
    filename: filename
  };
}

/**
 * Toggle recording state
 */
async function toggleRecording() {
  isRecording = !isRecording;
  
  if (isRecording) {
    sessionId = generateSessionId();
    sessionSteps = [];
    
    // Clear any existing session
    await chrome.storage.local.remove(['currentSession']);
  } else {
    await saveSession();
  }
  
  await chrome.storage.local.set({ isRecording });
  
  return {
    success: true,
    isRecording,
    sessionId: isRecording ? sessionId : null,
    message: isRecording ? 'Recording started' : 'Recording stopped'
  };
}

/**
 * Get current recording status
 */
async function getStatus() {
  await loadSession();
  return {
    isRecording,
    sessionId,
    stepCount: sessionSteps.length
  };
}

// Message handler for popup communication
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const handleAsync = async () => {
    switch (message.action) {
      case 'toggleRecording':
        return await toggleRecording();
      
      case 'getStatus':
        return await getStatus();
      
      case 'captureStep':
        return await handleCaptureStep();
      
      case 'markVerification':
        return await handleVerificationPoint();
      
      case 'exportSession':
        return await exportSession();
      
      case 'getSessionData':
        await loadSession();
        return {
          success: true,
          sessionId,
          stepCount: sessionSteps.length,
          steps: sessionSteps
        };
      
      default:
        return { success: false, message: 'Unknown action' };
    }
  };
  
  handleAsync().then(sendResponse);
  
  // Return true to indicate async response
  return true;
});

// Handle keyboard commands
chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'capture-step') {
    const result = await handleCaptureStep();
    console.log('Capture step result:', result);
  } else if (command === 'mark-verification') {
    const result = await handleVerificationPoint();
    console.log('Verification result:', result);
  }
});
