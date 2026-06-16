// src/commands/init.ts
import { Command } from "@oclif/core";
import fs from "fs/promises";
import path from "path";
import * as readline from "readline/promises";
import { stdin as input, stdout as output } from "process";
import yaml from "yaml";
var Init = class extends Command {
  static description = "Interactive wizard to create envsync.config.yaml";
  async run() {
    const rl = readline.createInterface({ input, output });
    this.log("Welcome to envsync-check init wizard!");
    const config = {
      reference: ".env.example",
      sources: []
    };
    const files = await fs.readdir(process.cwd());
    const envFiles = files.filter((f) => f.startsWith(".env"));
    if (envFiles.includes(".env.example")) {
      this.log("Detected .env.example. Setting as reference.");
      config.sources.push({ type: "local", name: "local-example", path: ".env.example" });
    } else {
      const ref = await rl.question("No .env.example found. What is your reference env file? ");
      config.reference = ref || ".env.example";
      config.sources.push({ type: "local", name: "local-reference", path: config.reference });
    }
    if (envFiles.includes(".env")) {
      const addLocal = await rl.question("Detected .env. Add to sources? (Y/n) ");
      if (addLocal.toLowerCase() !== "n") {
        config.sources.push({ type: "local", name: "local-env", path: ".env" });
      }
    }
    const addGithub = await rl.question("Do you want to configure a GitHub source? (y/N) ");
    if (addGithub.toLowerCase() === "y") {
      const repo = await rl.question("Enter GitHub repo (owner/repo): ");
      config.sources.push({
        type: "github",
        name: "github-secrets",
        repo,
        kinds: ["secrets", "variables"]
      });
    }
    const addCloudflare = await rl.question(
      "Do you want to configure a Cloudflare Pages source? (y/N) "
    );
    if (addCloudflare.toLowerCase() === "y") {
      const project = await rl.question("Enter Cloudflare project name: ");
      const environment = await rl.question("Enter environment (production/preview): ");
      config.sources.push({
        type: "cloudflare",
        name: `cloudflare-${environment}`,
        project,
        environment
      });
    }
    rl.close();
    const outPath = path.join(process.cwd(), "envsync.config.yaml");
    await fs.writeFile(outPath, yaml.stringify(config));
    this.log(`
Created ${outPath}!`);
  }
};
export {
  Init as default
};
//# sourceMappingURL=init.js.map