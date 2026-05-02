/**
 * QA Documentation Recorder - Content Script
 * 
 * Injected into all pages to extract DOM context, detect navigation changes,
 * and generate deterministic test step descriptions.
 */

// Store last known URL and title for navigation detection
let lastUrl = window.location.href;
let lastTitle = document.title;

/**
 * Extract accessible text from an element using priority order:
 * 1. aria-label
 * 2. title attribute
 * 3. placeholder (for inputs)
 * 4. trimmed innerText
 * 5. tag name fallback
 */
function getElementText(element) {
  if (!element) return null;
  
  // Priority 1: aria-label
  const ariaLabel = element.getAttribute('aria-label');
  if (ariaLabel && ariaLabel.trim()) {
    return ariaLabel.trim();
  }
  
  // Priority 2: title attribute
  const title = element.getAttribute('title');
  if (title && title.trim()) {
    return title.trim();
  }
  
  // Priority 3: placeholder for input elements
  if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') {
    const placeholder = element.getAttribute('placeholder');
    if (placeholder && placeholder.trim()) {
      return `input field "${placeholder.trim()}"`;
    }
  }
  
  // Priority 4: trimmed innerText (limit length)
  const innerText = element.innerText?.trim();
  if (innerText && innerText.length > 0 && innerText.length < 200) {
    return innerText.replace(/\s+/g, ' ');
  }
  
  // Priority 5: tag name with relevant attributes
  const tagName = element.tagName.toLowerCase();
  const id = element.id ? `#${element.id}` : '';
  const className = element.className && typeof element.className === 'string' 
    ? `.${element.className.split(' ')[0]}` : '';
  
  return `<${tagName}${id}${className}>`;
}

/**
 * Detect the parent section/container of an element
 * Traverses up the DOM tree to find semantic containers
 */
function detectSection(element) {
  if (!element) return 'General';
  
  const sectionSelectors = [
    'nav', 'header', 'main', 'section', 'article', 'aside', 'footer',
    '[role="navigation"]', '[role="main"]', '[role="region"]',
    '.container', '.content', '.panel', '.card', '.modal', '.dialog'
  ];
  
  let current = element;
  const maxDepth = 10;
  let depth = 0;
  
  while (current && depth < maxDepth) {
    // Check if current element matches a section selector
    for (const selector of sectionSelectors) {
      if (current.matches?.(selector) || current.closest?.(selector)) {
        const tagName = current.tagName?.toLowerCase();
        const role = current.getAttribute?.('role');
        const className = current.className || '';
        
        if (tagName && ['nav', 'header', 'main', 'section', 'article'].includes(tagName)) {
          return `Section: ${tagName}`;
        }
        if (role) {
          return `Section: ${role}`;
        }
        if (className) {
          return `Container: ${className.split(' ')[0]}`;
        }
      }
    }
    
    // Check for heading elements as section indicators
    const heading = current.closest?.('h1, h2, h3, h4, h5, h6');
    if (heading && heading !== current) {
      const headingText = heading.innerText?.trim().substring(0, 50);
      if (headingText) {
        return `Section: ${headingText}`;
      }
    }
    
    current = current.parentElement;
    depth++;
  }
  
  return 'General';
}

/**
 * Find the most relevant interactable element at or near the center of viewport
 * or the currently focused element
 */
function getTargetElement() {
  // First check for focused element
  if (document.activeElement && document.activeElement !== document.body) {
    return document.activeElement;
  }
  
  // Try to find common interactable elements
  const interactableSelectors = [
    'button:not([disabled])',
    'a[href]',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[role="button"]',
    '[role="link"]',
    '[role="menuitem"]',
    '[role="tab"]',
    '[clickable]',
    '.btn',
    '[onclick]'
  ];
  
  for (const selector of interactableSelectors) {
    const elements = document.querySelectorAll(selector);
    if (elements.length > 0) {
      // Return the last visible element (most likely the one interacted with)
      for (let i = elements.length - 1; i >= 0; i--) {
        const el = elements[i];
        const rect = el.getBoundingClientRect();
        const isVisible = rect.width > 0 && rect.height > 0 && 
                         rect.top >= -rect.height && 
                         rect.left >= -rect.width;
        if (isVisible) {
          return el;
        }
      }
    }
  }
  
  // Fallback to body
  return document.body;
}

/**
 * Generate action description based on element type and context
 */
function generateActionDescription(element, stepType) {
  if (!element) return 'Performed an action';
  
  const tagName = element.tagName?.toLowerCase();
  const elementText = getElementText(element);
  const role = element.getAttribute?.('role');
  
  // Navigation actions
  if (tagName === 'a' || role === 'link') {
    return `Navigated to ${elementText || 'a link'}`;
  }
  
  // Button clicks
  if (tagName === 'button' || role === 'button') {
    return `Clicked on ${elementText || 'button'}`;
  }
  
  // Input interactions
  if (tagName === 'input') {
    const inputType = element.type || 'text';
    if (inputType === 'checkbox') {
      return `Toggled checkbox: ${elementText || inputType}`;
    }
    if (inputType === 'radio') {
      return `Selected radio option: ${elementText || inputType}`;
    }
    if (inputType === 'submit') {
      return `Submitted form: ${elementText || 'form'}`;
    }
    return `Interacted with input field: ${elementText || inputType}`;
  }
  
  // Select dropdowns
  if (tagName === 'select') {
    return `Selected from dropdown: ${elementText || 'dropdown'}`;
  }
  
  // Text areas
  if (tagName === 'textarea') {
    return `Entered text in: ${elementText || 'text area'}`;
  }
  
  // Generic clickable elements
  if (element.onclick || element.getAttribute?.('onclick')) {
    return `Clicked on ${elementText || 'interactive element'}`;
  }
  
  // Verification-specific descriptions
  if (stepType === 'verification') {
    return `Verified: ${elementText || 'element'} is in expected state`;
  }
  
  // Default fallback
  return `Interacted with ${elementText || tagName || 'element'}`;
}

/**
 * Get current page context information
 */
function getPageContext() {
  return {
    url: window.location.href,
    pageTitle: document.title,
    path: window.location.pathname,
    hash: window.location.hash
  };
}

/**
 * Build complete DOM context for a step
 */
function getDomContext(stepType = 'action') {
  const targetElement = getTargetElement();
  const pageContext = getPageContext();
  
  return {
    action: generateActionDescription(targetElement, stepType),
    section: detectSection(targetElement),
    elementInfo: {
      tagName: targetElement?.tagName?.toLowerCase() || 'unknown',
      text: getElementText(targetElement),
      role: targetElement?.getAttribute?.('role'),
      id: targetElement?.id || null,
      className: targetElement?.className || null,
      ariaLabel: targetElement?.getAttribute?.('aria-label')
    },
    url: pageContext.url,
    pageTitle: pageContext.pageTitle,
    expectedState: stepType === 'verification' ? 'visible' : null
  };
}

/**
 * Detect navigation changes via URL or title
 */
function detectNavigationChange() {
  const currentUrl = window.location.href;
  const currentTitle = document.title;
  
  if (currentUrl !== lastUrl || currentTitle !== lastTitle) {
    const changeType = currentUrl !== lastUrl ? 'url' : 'title';
    const oldUrl = lastUrl;
    const oldTitle = lastTitle;
    
    lastUrl = currentUrl;
    lastTitle = currentTitle;
    
    return {
      detected: true,
      changeType,
      from: { url: oldUrl, title: oldTitle },
      to: { url: currentUrl, title: currentTitle },
      context: getDomContext('navigation')
    };
  }
  
  return { detected: false };
}

/**
 * Set up MutationObserver to detect dynamic content changes
 */
function setupMutationObserver() {
  const observer = new MutationObserver((mutations) => {
    // Check for navigation changes on mutations
    const navChange = detectNavigationChange();
    if (navChange.detected) {
      console.log('QA Recorder: Navigation detected', navChange);
      // Could automatically log navigation steps here if needed
    }
  });
  
  // Observe document body for child list and subtree changes
  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'hidden', 'aria-*']
  });
  
  return observer;
}

/**
 * Handle messages from background script
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  try {
    switch (message.action) {
      case 'getDomContext':
        const context = getDomContext(message.stepType);
        sendResponse({ success: true, ...context });
        break;
      
      case 'checkNavigation':
        const navChange = detectNavigationChange();
        sendResponse(navChange);
        break;
      
      default:
        sendResponse({ success: false, message: 'Unknown action' });
    }
  } catch (error) {
    console.error('Content script error:', error);
    sendResponse({ success: false, error: error.message });
  }
  
  // Return true to indicate async response (even though we respond synchronously)
  return true;
});

// Initialize on load
(function init() {
  // Set up mutation observer for dynamic content detection
  setupMutationObserver();
  
  // Initial navigation state
  lastUrl = window.location.href;
  lastTitle = document.title;
  
  console.log('QA Documentation Recorder content script loaded');
})();
