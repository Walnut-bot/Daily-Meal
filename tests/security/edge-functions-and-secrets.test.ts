import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function collectSourceFiles(dirPath: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dirPath)) return results;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('sécurité statique : Edge Functions, secrets et journaux (Phase 13)', () => {
  it('protège les deux Edge Functions par vérification JWT serveur stricte', () => {
    for (const fnName of ['delete-account', 'analyze-stock-photo']) {
      const code = fs.readFileSync(
        path.join(ROOT, 'supabase', 'functions', fnName, 'index.ts'),
        'utf-8',
      );
      expect(code).toContain("req.method !== 'POST'");
      expect(code).toContain("authHeader.startsWith('Bearer ')");
      expect(code).toContain('supabaseAdmin.auth.getUser(accessToken)');
      expect(code).toContain('401');
    }

    const analyzeCode = fs.readFileSync(
      path.join(ROOT, 'supabase', 'functions', 'analyze-stock-photo', 'index.ts'),
      'utf-8',
    );
    expect(analyzeCode).toContain('payload.consentAccepted !== true');
    expect(analyzeCode).toContain('MAX_PHOTOS_PER_REQUEST');
    expect(analyzeCode).toContain('MAX_SINGLE_IMAGE_BYTES');
    expect(analyzeCode).toContain('MAX_SCANS_PER_DAY');
    expect(analyzeCode).toContain('ai_scan_usage');

    const configToml = fs.readFileSync(path.join(ROOT, 'supabase', 'config.toml'), 'utf-8');
    expect(configToml).toContain('[functions.delete-account]');
    expect(configToml).toContain('[functions.analyze-stock-photo]');
    expect(configToml).toContain('verify_jwt = false');
  });

  it('ne contient aucun appel console.* dans le code applicatif ni dans les Edge Functions', () => {
    const files = [
      ...collectSourceFiles(path.join(ROOT, 'src')),
      ...collectSourceFiles(path.join(ROOT, 'app')),
      ...collectSourceFiles(path.join(ROOT, 'supabase', 'functions')),
    ];

    const offenders: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf-8');
      if (/\bconsole\.(log|warn|error|info|debug)\s*\(/.test(content)) {
        offenders.push(path.relative(ROOT, file));
      }
    }

    expect(offenders).toEqual([]);
  });

  it('n’expose aucune clé secrète serveur côté client (src/ et app/)', () => {
    const clientFiles = [
      ...collectSourceFiles(path.join(ROOT, 'src')),
      ...collectSourceFiles(path.join(ROOT, 'app')),
    ];

    const secretPatterns = [
      /SUPABASE_SERVICE_ROLE_KEY/,
      /EXPO_PUBLIC_.*SERVICE_ROLE/i,
      /EXPO_PUBLIC_.*OPENAI/i,
      /EXPO_PUBLIC_.*GEMINI/i,
      /sb_secret_/,
      /sk-[A-Za-z0-9]{20,}/,
      /AIza[0-9A-Za-z_-]{30,}/,
    ];

    const leaks: string[] = [];
    for (const file of clientFiles) {
      const content = fs.readFileSync(file, 'utf-8');
      for (const pattern of secretPatterns) {
        if (pattern.test(content)) {
          leaks.push(`${path.relative(ROOT, file)} (${pattern.source})`);
        }
      }
    }

    expect(leaks).toEqual([]);
  });
});
