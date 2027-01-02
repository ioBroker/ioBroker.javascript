/**
 * Copyright 2018-2026 bluefox <dogafox@gmail.com>
 *
 * MIT License
 *
 */

const {
    rmSync,
    readFileSync,
    writeFileSync,
    existsSync,
    mkdirSync,
    renameSync,
    unlinkSync,
    copyFileSync,
} = require('node:fs');
const { join } = require('node:path');
const { execSync } = require('node:child_process');
const JSZip = require('jszip');
const { deleteFoldersRecursive, copyFiles, npmInstall, buildReact } = require('@iobroker/build-tools');

function adminClean() {
    deleteFoldersRecursive(`${__dirname}/admin/custom`);
    deleteFoldersRecursive(`${__dirname}/src-admin/build`);
}

function adminCopy() {
    copyFiles(['src-admin/build/assets/*.css', '!src-admin/build/assets/src_bootstrap_*.css'], 'admin/custom/assets');
    copyFiles(['src-admin/build/assets/*.js'], 'admin/custom/assets');
    copyFiles(['src-admin/build/assets/*.map'], 'admin/custom/assets');
    copyFiles(['src-admin/build/customComponents.js'], 'admin/custom');
    copyFiles(['src-admin/build/customComponents.js.map'], 'admin/custom');
    copyFiles(['src-admin/src/i18n/*.json'], 'admin/custom/i18n');
}

function clean() {
    deleteFoldersRecursive(`${__dirname}/admin`, [
        'jsonConfig.json',
        'javascript.png',
        'javascript.svg',
        'vsFont',
        'i18n',
        'img',
    ]);
    deleteFoldersRecursive(`${__dirname}/src-editor/build`);
}

function copyAllFiles() {
    copyFiles(
        ['src-editor/build/**/*', '!src-editor/build/index.html', '!src-editor/build/google-blockly/blockly-*.*.*.tgz'],
        'admin/',
    );

    let index = readFileSync(`${__dirname}/src-editor/build/index.html`).toString();
    index = index.replace('href="/', 'href="');
    index = index.replace('src="/', 'src="');
    writeFileSync(`${__dirname}/admin/tab.html`, index);
}

function replaceScript(text, replaceText) {
    if (text.includes(replaceText)) {
        return text;
    }
    const lines = text.split('\n');
    let found = false;
    let done = false;
    const newLines = [];
    for (let i = 0; i < lines.length; i++) {
        if (!done && lines[i].includes('<script>')) {
            found = true;
            newLines.push(`    ${replaceText}`);
        } else if (!done && found && lines[i].includes('</script>')) {
            found = false;
            done = true;
        } else if (!found) {
            newLines.push(lines[i]);
        }
    }

    return newLines.join('\n');
}

function patch() {
    if (existsSync(`${__dirname}/admin/tab.html`)) {
        let code = readFileSync(`${__dirname}/admin/tab.html`).toString('utf8');
        code = replaceScript(
            code,
            `<script type="text/javascript" onerror="setTimeout(function(){window.location.reload()}, 5000)" src="./../../lib/js/socket.io.js"></script>`,
        );
        // Monaco (vs/loader.js, vs/configure.js) is not added here: the editor loads it on first use,
        // see src-editor/src/Components/loadMonaco.ts

        writeFileSync(`${__dirname}/admin/tab.html`, code);
    }

    const buffer = Buffer.from(JSON.parse(readFileSync(`${__dirname}/admin/vsFont/codicon.json`).toString()), 'base64');

    // this is a workaround for TTF file. somehow it will always corrupt, so we pack it into ZIP
    return new Promise(resolve =>
        JSZip.loadAsync(buffer).then(zip =>
            zip
                .file('codicon.ttf')
                .async('arraybuffer')
                .then(data => {
                    if (!existsSync(`${__dirname}/admin/vs/base/browser/ui/codicons/codicon/`)) {
                        mkdirSync(`${__dirname}/admin/vs/base/browser/ui/codicons/codicon/`, {
                            recursive: true,
                        });
                    }

                    if (data.byteLength !== 73452) {
                        throw new Error('invalid font file!');
                    }
                    writeFileSync(
                        `${__dirname}/admin/vs/base/browser/ui/codicons/codicon/codicon.ttf`,
                        Buffer.from(data),
                    );
                    resolve();
                }),
        ),
    );
}

function monacoTypescript() {
    // This script downloads a version of monaco that is built with the specified TypeScript version.
    // Use this script to update to a version of TypeScript that is NOT supported by the official monaco-editor releases
    //
    // For a list of versions, check https://typescript.azureedge.net/indexes/releases.json
    // See also https://github.com/microsoft/TypeScript-Website/tree/v2/packages/sandbox how the TypeScript team
    // does it on their website

    let version = process.argv.find(arg => arg.startsWith('--version='));
    if (!version) {
        throw new Error('you must provide a version with the flag --version=<ts-version>');
    } else {
        version = version.substr('--version='.length);
    }

    const vsDir = join(__dirname, 'src-editor/public/vs');

    // Download the tarball
    console.log('downloading new monaco version');
    execSync(`npm pack @typescript-deploys/monaco-editor@${version}`);

    console.log('cleaning up');
    // save the old configure.js
    renameSync(join(vsDir, 'configure.js'), join(__dirname, 'monaco.configure.js'));
    // delete everything else
    rmSync(vsDir, { recursive: true });
    mkdirSync(vsDir, { recursive: true });

    console.log('installing new version');
    // extract the new monaco-editor
    execSync(
        `tar -xvzf typescript-deploys-monaco-editor-${version}.tgz --strip-components=3 -C src-editor/public/vs package/min/vs`,
    );
    // and the .d.ts file
    execSync(
        `tar -xvzf typescript-deploys-monaco-editor-${version}.tgz --strip-components=1 -C src-editor/public/vs package/monaco.d.ts`,
    );

    console.log('finalizing');
    // restore the old configure.js
    renameSync(join(__dirname, 'monaco.configure.js'), join(vsDir, 'configure.js'));
    // delete the tarball
    unlinkSync(join(__dirname, `typescript-deploys-monaco-editor-${version}.tgz`));
}

function monacoUpdate() {
    // This script updated the monaco editor to the given official version. Only use this script
    // if the version supports the TypeScript version we want to support

    let version = process.argv.find(arg => arg.startsWith('--version='));
    if (!version) {
        throw new Error('you must provide a version with the flag --version=<editor-version>');
    } else {
        version = version.substr('--version='.length);
    }

    const vsDir = join(__dirname, 'src-editor/public/vs');

    // Download the tarball
    console.log('downloading new monaco version');
    execSync(`npm pack monaco-editor@${version}`);

    console.log('cleaning up');
    // save the old configure.js
    renameSync(join(vsDir, 'configure.js'), join(__dirname, 'monaco.configure.js'));
    // delete everything else
    rmSync(vsDir, { recursive: true });
    mkdirSync(vsDir, { recursive: true });

    console.log('installing new version');
    // extract the new monaco-editor
    execSync(`tar -xvzf monaco-editor-${version}.tgz --strip-components=3 -C src-editor/public/vs package/min/vs`);
    // and the .d.ts file
    execSync(`tar -xvzf monaco-editor-${version}.tgz --strip-components=1 -C src-editor/public/vs package/monaco.d.ts`);

    console.log('finalizing');
    // restore the old configure.js
    renameSync(join(__dirname, 'monaco.configure.js'), join(vsDir, 'configure.js'));
    // delete the tarball
    unlinkSync(join(__dirname, `monaco-editor-${version}.tgz`));
}

if (process.argv.includes('--copy-types')) {
    copyFileSync(`${__dirname}/src/types.d.ts`, `${__dirname}/build/types.d.ts`);
    copyFileSync(`${__dirname}/src/lib/javascript.d.ts`, `${__dirname}/build/lib/javascript.d.ts`);
} else if (process.argv.includes('--admin-0-clean')) {
    adminClean();
} else if (process.argv.includes('--admin-1-npm')) {
    npmInstall(`${__dirname}/src-admin/`).catch(e => {
        console.error(`Cannot install npm: ${e}`);
        process.exit(2);
    });
} else if (process.argv.includes('--admin-2-compile')) {
    buildReact(`${__dirname}/src-admin/`, { rootDir: __dirname, vite: true, tsc: true, exec: true }).catch(e => {
        console.error(`Cannot build widgets: ${e}`);
        process.exit(2);
    });
} else if (process.argv.includes('--admin-3-copy')) {
    adminCopy();
} else if (process.argv.includes('--admin-build')) {
    adminClean();
    npmInstall(`${__dirname}/src-admin/`)
        .then(() => buildReact(`${__dirname}/src-admin/`, { rootDir: __dirname, vite: true, tsc: true, exec: true }))
        .then(() => adminCopy())
        .catch(e => {
            console.error(`Cannot build admin controls: ${e}`);
            process.exit(2);
        });
} else if (process.argv.includes('--0-clean')) {
    clean();
} else if (process.argv.includes('--1-npm')) {
    if (!existsSync(`${__dirname}/src-editor/node_modules`)) {
        npmInstall(`${__dirname}/src-editor`).catch(e => {
            console.error(`Cannot install npm: ${e}`);
            process.exit(2);
        });
    }
} else if (process.argv.includes('--2-build')) {
    buildReact(`${__dirname}/src-editor/`, {
        rootDir: __dirname,
        vite: true,
        maxRam: 7000,
    }).catch(e => {
        console.error(`Cannot build react: ${e}`);
        process.exit(2);
    });
} else if (process.argv.includes('--3-copy')) {
    copyAllFiles();
} else if (process.argv.includes('--4-patch')) {
    patch().catch(e => {
        console.error(`Cannot patch: ${e}`);
        process.exit(2);
    });
} else if (process.argv.includes('--build')) {
    clean();
    npmInstall(`${__dirname}/src-editor`)
        .then(() =>
            buildReact(`${__dirname}/src-editor/`, {
                rootDir: __dirname,
                tsc: true,
                vite: true,
                maxRam: 7000,
            }),
        )
        .then(() => copyAllFiles())
        .then(() => patch())
        .catch(e => {
            console.error(`Cannot build: ${e}`);
            process.exit(2);
        });
} else if (process.argv.includes('--monaco-update')) {
    monacoUpdate();
} else if (process.argv.includes('--monaco-typescript')) {
    monacoTypescript();
} else {
    clean();
    adminClean();

    npmInstall(`${__dirname}/src-editor`)
        .then(() =>
            buildReact(`${__dirname}/src-editor/`, {
                rootDir: __dirname,
                vite: true,
                tsc: true,
                maxRam: 7000,
            }),
        )
        .then(() => copyAllFiles())
        .then(() => patch())
        .then(() => npmInstall(`${__dirname}/src-admin/`))
        .then(() => buildReact(`${__dirname}/src-admin/`, { rootDir: __dirname, vite: true, exec: true }))
        .then(() => adminCopy())
        .catch(e => {
            console.error(`Cannot build admin controls: ${e}`);
            process.exit(2);
        });
}
