export default async function handler(req, res) {
  // 1. Validar autenticación Bearer
  const authHeader = req.headers.authorization || "";
  if (authHeader !== `Bearer ${process.env.AUTH_TOKEN}`) {
    return res.status(401).send("No autorizado");
  }

  if (req.method !== "POST") {
    return res.status(200).send("MCP Server en Vercel activo");
  }

  const { id, method, params } = req.body || {};

  // 2. Handshake inicial de MCP
  if (method === "initialize") {
    return res.status(200).json({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "publicador-vitrinas-vercel", version: "1.0.0" }
      }
    });
  }

  // 3. Listar herramienta disponible para Claude
  if (method === "tools/list") {
    return res.status(200).json({
      jsonrpc: "2.0",
      id,
      result: {
        tools: [
          {
            name: "publicar_vitrina",
            description: "Publica un archivo HTML completo en la web y devuelve una URL pública para compartir con clientes.",
            inputSchema: {
              type: "object",
              properties: {
                nombre_archivo: {
                  type: "string",
                  description: "Nombre corto sin espacios ni tildes (ej: morros-park-1)"
                },
                html: {
                  type: "string",
                  description: "Código HTML completo y autocontenido de la vitrina"
                }
              },
              required: ["nombre_archivo", "html"]
            }
          }
        ]
      }
    });
  }

  // 4. Guardar HTML en GitHub (Vercel lo publica automáticamente)
  if (method === "tools/call" && params?.name === "publicar_vitrina") {
    const slugLimpio = (params.arguments.nombre_archivo || "vitrina")
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, "-")
      .replace(/-+/g, "-");

    const sufijo = Math.random().toString(36).substring(2, 6);
    const fileName = `${slugLimpio}-${sufijo}.html`;
    const contentBase64 = Buffer.from(params.arguments.html, "utf-8").toString("base64");

    const ghResponse = await fetch(
      `https://api.github.com/repos/${process.env.GITHUB_OWNER}/${process.env.GITHUB_REPO}/contents/${fileName}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
          "Content-Type": "application/json",
          "User-Agent": "vercel-mcp-publisher"
        },
        body: JSON.stringify({
          message: `Publicar vitrina ${fileName}`,
          content: contentBase64
        })
      }
    );

    if (!ghResponse.ok) {
      const errText = await ghResponse.text();
      return res.status(200).json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: `Error al publicar en GitHub: ${errText}` }],
          isError: true
        }
      });
    }

    const dominio = process.env.VERCEL_PROJECT_PRODUCTION_URL || req.headers.host;
    const urlFinal = `https://${dominio}/${fileName}`;

    return res.status(200).json({
      jsonrpc: "2.0",
      id,
      result: {
        content: [
          {
            type: "text",
            text: `Vitrina publicada exitosamente. Enlace público (estará activo en ~10 segundos): ${urlFinal}`
          }
        ]
      }
    });
  }

  if (id === undefined) {
    return res.status(204).end();
  }

  return res.status(200).json({ jsonrpc: "2.0", id, result: {} });
}
