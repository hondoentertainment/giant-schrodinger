import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function read(relPath) {
    return readFileSync(join(root, relPath), 'utf8');
}

describe('GitHub Pages redirect', () => {
    it.each(['pages-redirect/index.html', 'pages-redirect/404.html'])(
        '%s sends old Pages links to the live Vercel app',
        (relPath) => {
            const html = read(relPath);
            expect(html).toContain('rel="canonical" href="https://giant-schrodinger.vercel.app/"');
            expect(html).toContain('http-equiv="refresh"');
            expect(html).toContain('https://giant-schrodinger.vercel.app/');
            expect(html).toContain('window.location.replace');
            expect(html).toContain('window.location.search');
            expect(html).toContain('window.location.hash');
            expect(html).not.toContain('/assets/index-');
        },
    );

    it('does not rebuild the app on every main push', () => {
        const workflow = read('.github/workflows/deploy.yml');
        expect(workflow).toContain('pages-redirect');
        expect(workflow).toContain('workflow_dispatch');
        expect(workflow).toContain('ubuntu-24.04');
        expect(workflow).not.toContain('npm run build');
        expect(workflow).not.toMatch(/push:\s*\n\s*branches: \[ main \]\s*\n\s*workflow_dispatch/);
    });
});
