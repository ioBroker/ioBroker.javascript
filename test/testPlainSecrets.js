const assert = require('node:assert').strict;
const { findPlainSecretBlocks, findPlainSecretRanges, findPlainSecrets } = require('../build/lib/plainSecrets');
const { createBlocklyEnvironment } = require('./blockly/env');
const { healthFindings } = require('../build/lib/health');

/** Passwords in plain text in the scripts, for the system health of admin (#2547) */
describe('Passwords in plain text in the source of a script', () => {
    const pem = '-----BEGIN RSA PRIVATE KEY-----';
    const lines = source => findPlainSecrets(source, 'Javascript/js').lines;

    /** A Blockly script as the editor saves it */
    const blockly = (xml, code = "log('x');") =>
        `${code}\n//${Buffer.from(encodeURIComponent(`<xml xmlns="https://developers.google.com/blockly/xml">${xml}</xml>`)).toString('base64')}`;
    const secretBlock =
        '<block type="secret"><field name="NAME">Mail</field><field name="ATTR">password</field></block>';
    const text = value => `<field name="TEXT">${value}</field>`;
    const setVariable = (name, input) =>
        `<block type="variables_set"><field name="VAR" id="1">${name}</field><value name="VALUE">${input}</value></block>`;

    for (const source of [
        "const password = 'Geheim1';",
        'let mqttPassword: string = "Geheim1";',
        "const cfg = { user: 'x', pass: 'Geheim1' };",
        '{"token": "abc123def"}',
        "cfg['apiKey'] = `abc123def`;",
        "// const pwd = 'Geheim1';",
        "const secret = 'It\\'s1234';",
        "httpGet('http://admin:Geheim1@camera.local/');",
        "httpGet('http://camera.local/?usr=admin&pwd=Geheim1&x=1');",
        `headers: { Authorization: 'Basic ${Buffer.from('admin:Geheim1').toString('base64')}' }`,
        "headers: { Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.abc' }",
        `const key = '${pem}';`,
        "const mqttPass = 'Geheim1';",
        "db_pass: 'Geheim1'",
        "const password = 'Sommer.2024';",
        "headers: { 'X-Api-Key': 'abc123def' }",
        `const token = 'eyJ${'a1'.repeat(600)}';`,
        "log('token: ' + t); const password = 'Geheim1';",
        `'Basic ${Buffer.from('admin:Großes1').toString('base64')}'`,
    ]) {
        it(`finds ${source.substring(0, 60)}`, () => assert.deepEqual(lines(source), [1]));
    }

    for (const source of [
        "const password = SECRETS['mail'].password;",
        'httpGet(`http://camera.local/?password=${SECRETS.Cam.key}`);',
        'httpGet(`http://admin:${SECRETS.Cam.key}@camera.local/`);',
        "httpGet('http://camera.local/?token=' + token);",
        "const password = getState('0_userdata.0.mail.password').val;",
        "const token = '0_userdata.0.mail.token';",
        "const secret = 'system.credentials.mail';",
        "const password = '';",
        "const password = 'abc';",
        'const pwd = `${a}${b}12`;',
        "{ type: 'password', password: 'Please enter the password' }",
        "const password = '******';",
        "const password = '$/aes-192-cbc:0123456789abcdef:0123456789abcdef';",
        "log('Basic authentication required, Bearer authentication');",
        "const bypass = 'function1';",
        "const BYPASS = 'function1';",
        '// http://user:password@192.168.1.2/',
        "httpGet('http://user:{pw}@camera.local/?token=%TOKEN%');",
        "const password = 'DEIN-PASSWORT';",
        "{ password: 'Passwort:' }",
        "log('token: ' + t); log('and more');",
        'const url = "http://camera.local:8080/a@b";',
    ]) {
        it(`does not take ${source.substring(0, 60)} for one`, () => assert.deepEqual(lines(source), []));
    }

    it('tells every line once, also with Windows line ends', () => {
        const two = "a.password = 'Geheim1'; b.password = 'Geheim2';";
        assert.deepEqual(lines(`${two}\n\nlog('x');\n${two}`), [1, 4]);
        assert.deepEqual(lines(`log('x');\r\n${two}\r\n`), [2]);
    });

    it('finds a password in the code of a Blockly script', () => {
        const source = blockly(
            setVariable('password', `<shadow type="text">${text('Geheim1')}</shadow>`),
            "var password;\n\npassword = 'Geheim1';",
        );
        assert.deepEqual(findPlainSecrets(source, 'Blockly'), { lines: [3], hidden: false });
    });

    it('finds a password that is left below another Blockly block', () => {
        const covered = value => `<shadow type="text">${text(value)}</shadow>${secretBlock}`;
        for (const xml of [
            setVariable('password', covered('Geheim1')),
            // inside of other blocks
            `<block type="on"><statement name="STATEMENT">${setVariable('password', covered('Geheim1'))}</statement></block>`,
            // the parameters of sendTo have their names in the mutation
            `<block type="sendto_custom"><mutation items="host,password"></mutation><value name="ARG0"><shadow type="text">${text('localhost')}</shadow></value><value name="ARG1">${covered('Geheim1')}</value></block>`,
            // the attribute of an object, and the attributes of a new one
            `<block type="object_set_attr"><field name="ATTR">password</field><value name="VALUE">${covered('Geheim1')}</value></block>`,
            `<block type="object_new"><mutation><attribute id="ATTR_0" name="user"></attribute><attribute id="ATTR_1" name="password"></attribute></mutation><value name="ATTR_0"><shadow type="text">${text('admin')}</shadow></value><value name="ATTR_1">${covered('Geheim1')}</value></block>`,
            // Blockly allows spaces in names
            setVariable('api key', covered('Geheim1')),
            // a pattern in the text itself
            `<block type="http_get"><value name="URL">${covered('http://camera.local/?usr=a&amp;pwd=Geheim1')}</value></block>`,
        ]) {
            assert.deepEqual(findPlainSecrets(blockly(xml), 'Blockly'), { lines: [], hidden: true }, xml);
            // only the editor of Blockly writes that
            assert.equal(findPlainSecrets(blockly(xml), 'Javascript/js').hidden, false);
        }
        for (const xml of [
            setVariable('password', covered('')),
            setVariable('password', covered('Please enter it')),
            setVariable('room', covered('Kitchen')),
            // visible: that is in the code
            setVariable('password', `<shadow type="text">${text('Geheim1')}</shadow>`),
            // the text of the block on top and of the block around it
            setVariable(
                'password',
                `<shadow type="text">${text('')}</shadow><block type="text">${text('Geheim1')}</block>`,
            ),
            '',
        ]) {
            assert.equal(findPlainSecrets(blockly(xml), 'Blockly').hidden, false, xml);
        }
    });

    it('reads the XML of old scripts, which is not encoded', () => {
        const xml = setVariable('password', `<shadow type="text">${text('Geheim1')}</shadow>${secretBlock}`);
        assert.equal(findPlainSecrets(`log('x');\n//<xml>${xml}</xml>`, 'Blockly').hidden, true);
    });

    it('takes a Blockly script without or with damaged XML', () => {
        for (const source of ['', "log('x');", '//', '//%%%', `//${Buffer.from('%E0%A4%A').toString('base64')}`]) {
            assert.deepEqual(findPlainSecrets(source, 'Blockly'), { lines: [], hidden: false });
        }
    });

    it('stays fast with texts that are made to be slow', () => {
        const started = Date.now();
        for (const source of [
            'token'.repeat(200_000),
            "password = '".repeat(90_000),
            '://a:'.repeat(200_000),
            `Basic ${'A'.repeat(1_000_000)}`,
            `secret${' '.repeat(20)}`.repeat(40_000),
            `pwd='${'\\'.repeat(1_000_000)}`,
            blockly('<value name="'.repeat(50_000)),
            `//${Buffer.from(encodeURIComponent(`<xml${'<value '.repeat(20_000)}`)).toString('base64')}`,
            "token'='".repeat(100_000),
            'token="x '.repeat(100_000),
            blockly('<value name="A"><shadow><block>'.repeat(30_000)),
        ]) {
            findPlainSecrets(source, 'Blockly');
        }
        assert.ok(Date.now() - started < 5_000, `${Date.now() - started} ms`);
    });

    it('does not cut off the other findings of the instance', () => {
        const findings = healthFindings({
            scripts: [{ id: 'script.js.Old', name: 'Old', running: true, deprecated: ['request'] }],
            plainSecrets: Array.from({ length: 25 }, (_, i) => ({
                id: `script.js.S${i}`,
                name: `S${i}`,
                lines: [1],
                hidden: false,
            })),
        });
        assert.equal(findings.length, 20);
        assert.equal(findings[0].check, 'deprecatedApi');
    });

    it('is one finding per script in the area security, without the value', () => {
        const source = Array(7).fill("const password = 'Geheim1';").join('\n');
        const findings = healthFindings({
            scripts: [],
            plainSecrets: [
                { id: 'script.js.common.Mail', name: 'Mail', ...findPlainSecrets(source) },
                { id: 'script.js.common.Camera', name: 'Camera', lines: [3], hidden: true },
                { id: 'script.js.common.Blockly', name: 'Blockly', lines: [], hidden: true },
            ],
        });
        assert.deepEqual(
            findings.map(f => [f.check, f.severity, f.lens, f.subject]),
            ['Mail', 'Camera', 'Blockly'].map(name => ['plainSecret', 'info', 'security', `script.js.common.${name}`]),
        );
        assert.ok(findings[0].message.en.endsWith('Lines: 1, 2, 3, 4, 5, …'), findings[0].message.en);
        assert.ok(findings[1].message.de.endsWith('Zeilen: 3'), findings[1].message.de);
        assert.ok(findings[2].message.en.includes('below a block'), findings[2].message.en);
        assert.equal(findings[0].link, '#tab-javascript/script/script.js.common.Mail');
        assert.ok(!JSON.stringify(findings).includes('Geheim1'));
        for (const finding of findings) {
            assert.equal(Object.keys(finding.title).length, 11);
            for (const message of Object.values(finding.message)) {
                // admin cuts longer ones
                assert.ok(message.length <= 500 && !message.includes('%s'), message);
            }
        }
    });
});

/** The markers of the script editor (#2547) */
describe('Where passwords stand in the source of a script', () => {
    const basic = Buffer.from('admin:Geheim1').toString('base64');
    /** The marked texts, and the values that are compared with the credentials */
    const marked = source => {
        const values = [];
        const texts = findPlainSecretRanges(source, found => {
            values.push(...found);
            return [];
        }).map(({ start, end }) => source.substring(start, end));
        return { texts, values };
    };

    for (const [source, text, value] of [
        ["const password = 'Geheim1';", 'Geheim1', 'Geheim1'],
        ["cfg['apiKey'] = `abc123def`;", 'abc123def', 'abc123def'],
        ["const secret = 'It\\'s1234';", "It\\'s1234", "It's1234"],
        ["httpGet('http://admin:Geheim%401@camera.local/');", 'Geheim%401', 'Geheim@1'],
        ["httpGet('http://camera.local/?usr=admin&pwd=Geheim%401&x=1');", 'Geheim%401', 'Geheim@1'],
        ["httpGet('http://admin:100%x@camera.local/');", '100%x', '100%x'],
        [`headers: { Authorization: 'Basic ${basic}' }`, basic, 'Geheim1'],
        ["'Bearer eyJhbGciOiJIUzI1NiJ9.abc'", 'eyJhbGciOiJIUzI1NiJ9.abc', 'eyJhbGciOiJIUzI1NiJ9.abc'],
    ]) {
        it(`marks only the password in ${source}`, () => {
            const { texts, values } = marked(`// first line\n${source}`);
            assert.deepEqual(texts, [text]);
            assert.ok(values.includes(value), values.join());
        });
    }

    it('marks the first line of a private key', () => {
        const pem = '-----BEGIN PRIVATE KEY-----';
        assert.deepEqual(marked(`const x = \`${pem}\nMIIE\n\`;`).texts, [pem]);
    });

    it('marks a text that is found twice only once and in the order of the source', () => {
        const source = "const a = 'http://u:Geheim2@host';\nconst password = 'http://u:Geheim1@host/?token=abc123def';";
        assert.deepEqual(marked(source).texts, ['Geheim2', 'http://u:Geheim1@host/?token=abc123def']);
    });

    it('compares only the whole marked text, so that it can be replaced', () => {
        const url = 'http://u:Geheim1@host';
        assert.deepEqual([...new Set(marked(`const password = '${url}';`).values)], [url]);
    });

    it('names the credentials, but never the value', () => {
        const source = "const password = 'Geheim1'; const token = 'abc123def';";
        const found = findPlainSecretRanges(source, values =>
            values.includes('Geheim1') ? ['SECRETS.mail.password'] : [],
        );
        assert.deepEqual(found, [
            { start: 18, end: 25, credentials: ['SECRETS.mail.password'] },
            { start: 43, end: 52 },
        ]);
    });
});

/** The warnings on the blocks of the Blockly editor (#2547) */
describe('Which blocks have passwords in plain text', () => {
    const text = (id, value, tag = 'shadow') =>
        `<${tag} type="text" id="${id}"><field name="TEXT">${value}</field></${tag}>`;
    const secret = '<block type="secret" id="cover"><field name="NAME">Mail</field></block>';
    const setVariable = (name, input) =>
        `<block type="variables_set" id="set"><field name="VAR" id="v">${name}</field><value name="VALUE">${input}</value></block>`;
    const sendTo = input =>
        `<block type="sendto_custom" id="send"><mutation items="host,password"></mutation><value name="ARG0">${text('host', 'Geheim1')}</value><value name="ARG1">${input}</value></block>`;

    for (const [name, xml, expected] of [
        ['a text that is set to a variable', setVariable('mqttPassword', text('t', 'Geheim1')), [{ id: 't' }]],
        ['a text block instead of the shadow', setVariable('pwd', text('t', 'Geheim1', 'block')), [{ id: 't' }]],
        ['a parameter of sendTo', sendTo(text('t', 'Geheim1')), [{ id: 't' }]],
        ['a password in an address', setVariable('url', text('t', 'http://u:Geheim1@host/')), [{ id: 't' }]],
        ['the block that covers the text', setVariable('pwd', text('t', 'Geheim1') + secret), [{ id: 'cover', hidden: true }]],
        [
            'the text that covers another one, only as hidden',
            setVariable('pwd', text('t', 'Geheim1') + text('new', '', 'block')),
            [{ id: 'new', hidden: true }],
        ],
    ]) {
        it(`finds ${name}`, () => assert.deepEqual(findPlainSecretBlocks(`<xml>${xml}</xml>`), expected));
    }

    it('says first that the text of a block is a password, then that it covers one', () => {
        const xml = value => `<xml>${setVariable('pwd', text('t', 'Geheim1') + text('new', value, 'block'))}</xml>`;
        assert.deepEqual(findPlainSecretBlocks(xml('Geheim2')), [{ id: 'new' }]);
        assert.deepEqual(findPlainSecretBlocks(xml('')), [{ id: 'new', hidden: true }]);
    });

    it('finds in the code of the real blocks what the health report finds', function () {
        // the blocks are bundled first, which takes some seconds on a slow computer
        this.timeout(60000);
        const env = createBlocklyEnvironment();
        const script = Buffer.from("const password = 'Geheim1';").toString('base64');
        for (const block of [
            `<block type="procedures_defcustomnoreturn" id="x"><field name="NAME">f</field><field name="SCRIPT">${script}</field></block>`,
            `<block type="variables_set"><field name="VAR">password</field><value name="VALUE"><block type="text_join"><mutation items="2"></mutation><value name="ADD0">${text('x', 'Geheim1')}</value></block></value></block>`,
            `<block type="variables_set" id="x"><comment>password = 'Geheim1'</comment><field name="VAR">a</field><value name="VALUE">${text('y', 'b')}</value></block>`,
        ]) {
            const { code, xml } = env.save(`<xml xmlns="https://developers.google.com/blockly/xml">${block}</xml>`);
            assert.equal(findPlainSecrets(code).lines.length, 1, code);
            assert.deepEqual(findPlainSecretBlocks(xml), [{ id: 'x' }], xml);
        }
    });

    it('finds a password in the comment block', () => {
        const xml = `<xml><block type="comment" id="x"><field name="COMMENT">password = 'Geheim1'</field></block></xml>`;
        assert.deepEqual(findPlainSecretBlocks(xml), [{ id: 'x' }]);
    });

    for (const [name, xml] of [
        ['another variable', setVariable('name', text('t', 'Geheim1'))],
        [
            'the name of a variable that is read',
            setVariable('pwd', '<block type="variables_get" id="g"><field name="VAR">meinMqttWert1</field></block>'),
        ],
        ['the credentials', setVariable('pwd', text('t', '') + secret)],
        ['a script without blocks', ''],
    ]) {
        it(`does not find ${name}`, () => assert.deepEqual(findPlainSecretBlocks(`<xml>${xml}</xml>`), []));
    }

    it('names the credentials and compares the unescaped text', () => {
        const xml = `<xml>${setVariable('pwd', text('a', 'Geheim&amp;1'))}${sendTo(text('b', 'Geheim2'))}</xml>`;
        const found = findPlainSecretBlocks(xml, values => (values.includes('Geheim&1') ? ['SECRETS.mail.password'] : []));
        assert.deepEqual(found, [{ id: 'a', credentials: ['SECRETS.mail.password'] }, { id: 'b' }]);
    });
});
