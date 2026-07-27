#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { exec } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { z } from "zod";

const execAsync = promisify(exec);

const server = new McpServer({
  name: "squoosh-mcp",
  version: "1.0.0"
});

// Calculate the path to the CLI script
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const squooshCliPath = path.join(__dirname, "cli", "src", "prod.js");

server.tool(
  "compress_image",
  "KULLANIM TALİMATI: Kullanıcı 'görselleri squoosh mcp ile compress et', 'görseli optimize et' veya 'görselleri sıkıştır' dediğinde BU ARACI kullanmalısınız. Bu araç otomatik olarak `--mozjpeg` algoritmasını kullanarak en iyi sıkıştırmayı yapar ve çıktı dosyasını .jpg uzantısına çevirir. Aynı zamanda, uzantı .jpg olarak değiştiği için projedeki kaynak kodlarda (HTML, JS, CSS vb.) eski dosya adını yeni .jpg dosya adıyla güncelleme yeteneğine sahiptir (updateReferencesIn parametresi ile).",
  {
    inputFiles: z.array(z.string()).describe("Sıkıştırılacak girdi görsel dosyalarının yolları (örn: ['src/assets/image.png'])."),
    outputDir: z.string().describe("Sıkıştırılmış .jpg dosyalarının kaydedileceği klasör dizini (örn: 'src/assets/optimized')."),
    updateReferencesIn: z.array(z.string()).optional().describe("Opsiyonel: HTML, JS veya CSS gibi eski görsel isimlerinin yeni .jpg isimleriyle değiştirilmesi gereken hedef dosyaların listesi.")
  },
  async ({ inputFiles, outputDir, updateReferencesIn }) => {
    try {
      await fs.mkdir(outputDir, { recursive: true });

      const results = [];
      const renameMap = new Map();
      let anyFailed = false;

      for (const inputFile of inputFiles) {
        let inputStat;
        try {
          inputStat = await fs.stat(inputFile);
        } catch {
          anyFailed = true;
          results.push(`Dosya bulunamadı: ${inputFile}`);
          continue;
        }

        const oldName = path.basename(inputFile);
        const nameWithoutExt = path.parse(inputFile).name;
        const newName = `${nameWithoutExt}.jpg`;
        const outputFile = path.join(outputDir, newName);
        const inPlace = path.resolve(outputFile) === path.resolve(inputFile);
        renameMap.set(oldName, newName);

        const command = `node "${squooshCliPath}" --mozjpeg auto -d "${outputDir}" "${inputFile}"`;
        let stdout = "";
        let stderr = "";
        try {
          ({ stdout, stderr } = await execAsync(command));
        } catch (error) {
          anyFailed = true;
          results.push(`Sıkıştırma başarısız oldu: ${inputFile}\nHata: ${error.message}\n${error.stderr || ""}`);
          continue;
        }

        // The CLI can exit 0 without producing anything (e.g. a missing codec
        // dependency), so never trust the exit code alone - verify the file.
        let outputStat;
        try {
          outputStat = await fs.stat(outputFile);
        } catch {
          anyFailed = true;
          results.push(
            `Sıkıştırma başarısız oldu: ${inputFile}\n` +
              `Çıktı dosyası oluşmadı: ${outputFile}\n${stdout}${stderr}`
          );
          continue;
        }

        if (outputStat.size === 0) {
          anyFailed = true;
          results.push(`Sıkıştırma başarısız oldu: ${inputFile}\nÇıktı dosyası boş: ${outputFile}\n${stdout}${stderr}`);
          continue;
        }

        const before = inputStat.size;
        const after = outputStat.size;
        const percent = ((after / before) * 100).toFixed(1);
        const kb = (bytes) => `${(bytes / 1024).toFixed(1)}KB`;
        results.push(
          `Başarıyla sıkıştırıldı: ${inputFile} -> ${outputFile}\n` +
            `  ${kb(before)} -> ${kb(after)} (%${percent})` +
            (inPlace ? "\n  UYARI: çıktı girdinin üzerine yazıldı (outputDir girdi klasörüyle aynı)." : "")
        );
      }

      if (updateReferencesIn && updateReferencesIn.length > 0) {
        let referenceUpdates = [];
        for (const targetFile of updateReferencesIn) {
          try {
            let content = await fs.readFile(targetFile, "utf-8");
            let modified = false;

            for (const [oldName, newName] of renameMap.entries()) {
              if (oldName === newName) continue;
              const regex = new RegExp(oldName.replace(/[-\\/\\^$*+?.()|[\]{}]/g, '\\$&'), 'g');
              if (regex.test(content)) {
                content = content.replace(regex, newName);
                modified = true;
              }
            }

            if (modified) {
              await fs.writeFile(targetFile, content, "utf-8");
              referenceUpdates.push(`Referanslar güncellendi: ${targetFile}`);
            }
          } catch (err) {
            referenceUpdates.push(`Referans güncelleme başarısız oldu: ${targetFile} - ${err.message}`);
          }
        }
        if (referenceUpdates.length > 0) {
          results.push("\nReferans Güncellemeleri:\n" + referenceUpdates.join("\n"));
        } else {
          results.push("\nHiçbir referans güncellemesi gerekmedi veya bulunamadı.");
        }
      }

      return {
        content: [{ type: "text", text: results.join("\n") }],
        ...(anyFailed ? { isError: true } : {})
      };
    } catch (error) {
      return {
        content: [{ type: "text", text: `Hata: ${error.message}` }],
        isError: true
      };
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Squoosh MCP server running on stdio");
}

main().catch((error) => {
  console.error("Server error:", error);
  process.exit(1);
});