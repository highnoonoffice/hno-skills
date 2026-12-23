import { readFile } from 'node:fs/promises';
import { validateConfig, validateKnowledge } from './core.js';
try {
  const [configFile = 'config.json', knowledgeFile = 'knowledge.json'] = process.argv.slice(2);
  validateConfig(JSON.parse(await readFile(configFile, 'utf8')));
  validateKnowledge(JSON.parse(await readFile(knowledgeFile, 'utf8')));
  console.log('PASS: config and knowledge contract v1');
} catch (error) { console.error(error.message); process.exitCode = 1; }
