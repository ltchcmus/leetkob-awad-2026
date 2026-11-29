/* global document, fetch, AbortSignal */
const element = (id) => document.getElementById(id);
const routes = {
  create: () => ["POST", "/v1/labs"],
  lab: () => ["GET", "/v1/labs/" + encodeURIComponent(element("lab").value)],
  submit: () => [
    "POST",
    "/v1/labs/" + encodeURIComponent(element("lab").value) + "/submissions",
  ],
  status: () => [
    "GET",
    "/v1/submissions/" + encodeURIComponent(element("resource").value),
  ],
  reviews: () => [
    "GET",
    "/v1/labs/" + encodeURIComponent(element("lab").value) + "/reviews",
  ],
  decision: () => [
    "POST",
    "/v1/reviews/" +
      encodeURIComponent(element("resource").value) +
      "/decision",
  ],
  publish: () => [
    "POST",
    "/v1/labs/" + encodeURIComponent(element("lab").value) + "/publish",
  ],
};
element("prepare").addEventListener("click", async () => {
  try {
    const action = element("action").value;
    let body = {};
    if (action === "create") {
      const response = await fetch("/demo/lab.json");
      if (!response.ok) throw new Error("Không tải được official lab.");
      body = await response.json();
      body.deadline = new Date(Date.now() + 180000).toISOString();
    } else if (action === "submit") {
      const response = await fetch(
        "/demo/" + element("fixture").value + ".cpp",
      );
      if (!response.ok) throw new Error("Không tải được source.");
      body = { source: await response.text() };
    } else if (action === "decision") {
      body = {
        decision: "pass",
        evidence: [],
        reason: "TA reviewed source",
        expectedVersion: 0,
      };
    }
    element("body").value = JSON.stringify(body, null, 2);
    element("status").textContent =
      "JSON đã sẵn sàng. Kiểm tra nội dung rồi gửi.";
  } catch (error) {
    element("status").textContent = error.message;
  }
});
element("send").addEventListener("click", async () => {
  const button = element("send");
  button.disabled = true;
  try {
    const [method, route] = routes[element("action").value]();
    const token = element("token").value.trim();
    if (!token) throw new Error("Nhập token để xác thực.");
    const body =
      method === "POST"
        ? JSON.stringify(JSON.parse(element("body").value))
        : undefined;
    const response = await fetch(route, {
      method,
      body,
      signal: AbortSignal.timeout(30000),
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
    });
    const raw = await response.text();
    element("status").textContent =
      method + " " + route + " → HTTP " + response.status;
    let value;
    try {
      value = JSON.parse(raw);
    } catch {
      value = null;
    }
    element("response").textContent = value
      ? JSON.stringify(value, null, 2)
      : raw;
    if (value?.labId) element("lab").value = value.labId;
    if (value?.submissionId) element("resource").value = value.submissionId;
  } catch (error) {
    element("status").textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
