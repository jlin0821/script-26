// Function to run the main logic
function enableElements() {
    var elements = document.querySelectorAll('button, input');
    for (var j = 0; j < elements.length; j++) {
        var element = elements[j];
        if (element.hasAttribute('disabled')) {
            element.removeAttribute('disabled');
            element.style.pointerEvents = 'auto';
            element.style.opacity = '1';
        }
    }
}

// Create a new MutationObserver
var observer = new MutationObserver(enableElements);

// Start observing the document body for changes
observer.observe(document.body, {
    childList: true, // Listen for new elements being added
    subtree: true    // Listen for changes in all descendants
});

// Run the function once initially
enableElements();