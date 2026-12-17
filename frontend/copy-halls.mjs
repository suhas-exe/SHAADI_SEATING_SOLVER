import { cpSync, existsSync, mkdirSync } from "node:fs";

mkdirSync("src/halls", { recursive: true });
if (existsSync("../data/halls")) {
  cpSync("../data/halls", "src/halls", { recursive: true });
} else if (existsSync("src/mocks/halls")) {
  cpSync("src/mocks/halls", "src/halls", { recursive: true });
}
