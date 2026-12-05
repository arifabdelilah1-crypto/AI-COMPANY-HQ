// Legacy entry point. A cached older index.html may still load this file.
// Send the user to the current HQ instead of showing the previous dashboard.
document.body.innerHTML = '<main style="font:1rem system-ui;max-width:32rem;margin:15vh auto;padding:1rem"><h1>HQ has been updated</h1><p>You opened an older copy of AI Company HQ.</p><p><a href="./?v=' + Date.now() + '#office">Open the current office</a></p></main>';
