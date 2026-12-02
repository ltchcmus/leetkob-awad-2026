/* global console */
import http from "node:http";
import net from "node:net";
const server = http.createServer((_request, response) => {
  response.writeHead(403);
  response.end();
});
server.on("connect", (request, client, head) => {
  if (request.url !== "api.groq.com:443") {
    client.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    console.info(
      JSON.stringify({ event: "denied", at: new Date().toISOString() }),
    );
    return;
  }
  const upstream = net.connect({ host: "api.groq.com", port: 443 });
  upstream.setTimeout(35000, () => upstream.destroy());
  client.on("error", () => upstream.destroy());
  upstream.on("error", () => client.destroy());
  client.on("close", () => upstream.destroy());
  upstream.on("connect", () => {
    client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    if (head.length) upstream.write(head);
    client.pipe(upstream);
    upstream.pipe(client);
    console.info(
      JSON.stringify({
        event: "allowed-groq-tunnel",
        at: new Date().toISOString(),
      }),
    );
  });
});
server.requestTimeout = 40000;
server.listen(3128, "0.0.0.0");
