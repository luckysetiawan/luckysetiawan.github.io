(() => {
  "use strict";

  const email = document.querySelector(".contact-email");
  const address = email.textContent.trim();
  const button = document.querySelector(".copy-email");
  const status = document.querySelector(".copy-status");
  let resetTimer;

  button.setAttribute("aria-label", `Copy email address ${address}`);
  button.disabled = false;
  button.addEventListener("click", async () => {
    let copied = false;
    try {
      await navigator.clipboard.writeText(address);
      copied = true;
    } catch {
      // Wait for the click to finish clearing any previous selection.
      requestAnimationFrame(() => window.getSelection()?.selectAllChildren(email));
    }

    button.classList.toggle("is-copied", copied);
    status.textContent = copied ? "Email copied" : "Copy the selected address manually";
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      button.classList.remove("is-copied");
      status.textContent = "";
    }, copied ? 2000 : 5000);
  });
})();
