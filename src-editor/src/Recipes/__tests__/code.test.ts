import { describe, expect, it } from 'vitest';

import { neededStates } from '../analyze';
import { buildRecipe, codeStrings, suggestItems, usedIds } from '../exportRecipe';
import {
    blocklySource,
    hasLocalChanges,
    kindOfEngine,
    recipeKind,
    recipeTemplate,
    renderRecipe,
    sampleValues,
    scriptCode,
    sourceHash,
} from '../logic';
import { jsNumber, jsString, parseTemplate, renderTemplate } from '../template';
import type { Recipe, RecipeDevice } from '../types';

import temperatureAverage from './fixtures/temperature-average.json';
import lightOnMotion from './fixtures/light-on-motion.json';

const average = temperatureAverage as unknown as Recipe;
const lamp = (id: string, type = 'light'): RecipeDevice => ({ id, name: id, type, states: { SET: `${id}.SET` } });

describe('recipes in code: placeholders', () => {
    it('puts in one complete JavaScript value for every type', () => {
        const inputs = {
            n: { type: 'number' },
            b: { type: 'boolean' },
            s: { type: 'string' },
            t: { type: 'time' },
            st: { type: 'state' },
            dev: { type: 'device', deviceType: 'light' },
            list: { type: 'device', deviceType: 'light', multiple: true },
        } as Recipe['inputs'];
        const values = {
            n: -2,
            b: false,
            s: 'say "hi"',
            t: '07:05',
            st: 'a.0.b',
            dev: lamp('l1'),
            list: [lamp('a'), lamp('b')],
        };
        expect(
            renderTemplate(
                '{{n}}|{{b}}|{{s}}|{{t}}|{{t.hour}}|{{st}}|{{dev}}|{{dev.SET}}|[{{#each list}}{{list.SET}},{{/each}}]',
                inputs,
                values,
                { format: 'js' },
            ),
        ).toBe('(-2)|false|"say \\"hi\\""|"07:05"|7|"a.0.b"|"l1"|"l1.SET"|["a.SET","b.SET",]');
        // the same template as XML, as Blockly wants it
        expect(renderTemplate('{{b}}|{{s}}', inputs, values)).toBe('FALSE|say &quot;hi&quot;');
    });

    it('escapes texts like the catalog does', () => {
        const separator = String.fromCharCode(0x2028);
        for (const text of ['a"b\\c\nd', `x${separator}y`, '`${evil}`', 'end */ of comment']) {
            expect(new Function(`return ${jsString(text)};`)()).toBe(text);
            expect(jsString(text)).not.toMatch(/[`\n]|\$\{|\*\//);
        }
        expect(jsNumber(3)).toBe('3');
        expect(jsNumber(-3)).toBe('(-3)');
        expect(() => jsNumber('x')).toThrow(/no number/);
    });
});

describe('recipes in code: kinds, scripts and hashes', () => {
    it('knows the kind of a recipe and of a script', () => {
        expect(recipeKind(average)).toBe('typescript');
        expect(recipeKind(lightOnMotion as unknown as Recipe)).toBe('blockly');
        expect(recipeKind({ ...average, typescript: undefined })).toBeNull();
        expect(recipeKind({ ...average, javascript: 'log(1);' })).toBeNull();
        expect(recipeTemplate(average)).toBe(average.typescript);
        expect(kindOfEngine('TypeScript/ts')).toBe('typescript');
        expect(kindOfEngine('Javascript/js')).toBe('javascript');
        expect(kindOfEngine('Blockly')).toBe('blockly');
    });

    it('fills in the code of a TypeScript recipe', () => {
        const values = {
            sensors: [
                { id: 'hm.0.t1', name: 't1', type: 'temperature', states: { ACTUAL: 'hm.0.t1.TEMPERATURE' } },
                { id: 'hm.0.t2', name: 't2', type: 'thermostat', states: { ACTUAL: 'hm.0.t2.ACTUAL_TEMPERATURE' } },
            ],
            target: '0_userdata.0.average',
            decimals: 1,
        };
        const code = renderRecipe(average, values);
        expect(code).toContain(
            'const sensors: string[] = [\n    "hm.0.t1.TEMPERATURE",\n    "hm.0.t2.ACTUAL_TEMPERATURE",\n];',
        );
        expect(code).toContain('const target = "0_userdata.0.average";');
        expect(code).toContain('const decimals = 1;');
        expect(code).not.toContain('{{');
        // the preview works without devices
        expect(renderRecipe(average, sampleValues(average, 'en'))).not.toContain('{{');
    });

    it('knows which states the devices of a code recipe need', () => {
        expect(neededStates(parseTemplate(recipeTemplate(average)), average.inputs)).toEqual({
            sensors: { temperature: ['ACTUAL'], thermostat: ['ACTUAL'] },
        });
    });

    it('hashes all of the code, also a comment in the last line', () => {
        // looks like the line with the XML of a Blockly script
        const code = "log('a');\n//abc\n";
        expect(scriptCode(code, 'javascript')).toBe("log('a');\n//abc");
        // in Blockly that line is left out
        expect(scriptCode(code, 'blockly')).toBe("log('a');");
        const info = { id: 'x', version: '1.0.0', params: {}, hash: sourceHash(code, 'typescript') };
        expect(hasLocalChanges(code.replace(/\n/g, '\r\n'), info, 'typescript')).toBe(false);
        expect(hasLocalChanges(code.replace('abc', 'abd'), info, 'typescript')).toBe(true);
        // a Blockly script keeps its hash
        const blockly = blocklySource("log('a');", '<xml></xml>');
        expect(sourceHash(blockly)).toBe(sourceHash(blockly, 'blockly'));
    });
});

describe('recipes in code: export', () => {
    it('finds string literals, not in comments, template literals or regular expressions', () => {
        const code = [
            "const a = 'hm.0.a.STATE'; // 'in.a.comment'",
            '/* "in.another.comment" */',
            'const b = "zigbee.0.b.on";',
            "const t = `text 'not.this' ${ 'but.this' } end`;",
            "const r = /'not.a.string'/g;",
            "const d = 4 / 2 / 1; const e = 'after.division';",
            "const esc = 'it\\'s';",
        ].join('\n');
        expect(codeStrings(code).map(item => item.text)).toEqual([
            'hm.0.a.STATE',
            'zigbee.0.b.on',
            'but.this',
            'after.division',
            "it's",
        ]);
        const [first] = codeStrings(code);
        expect(code.slice(first.start, first.end)).toBe("'hm.0.a.STATE'");
    });

    it('turns the IDs of a script into placeholders, quotes included', () => {
        const objects = {
            'hm.0.lamp': { type: 'channel', common: { name: 'Lamp' } },
            'hm.0.lamp.STATE': {
                type: 'state',
                common: { name: 'on', role: 'switch.light', type: 'boolean', write: true },
            },
            '0_userdata.0.note': { type: 'state', common: { name: 'Note', role: 'text', type: 'string', write: true } },
        } as unknown as Parameters<typeof usedIds>[1];
        const code = "const lamp = 'hm.0.lamp.STATE';\nconst note = \"0_userdata.0.note\";\nlog('hm.0.unknown');\n";
        expect(usedIds(code, objects, 'javascript')).toEqual(['hm.0.lamp.STATE', '0_userdata.0.note']);

        const items = suggestItems(code, objects, 'en', 'javascript');
        const exported = buildRecipe(
            code,
            items,
            {
                id: 'my-recipe',
                title: { en: 'x', de: 'x' },
                description: { en: 'x', de: 'x' },
                author: 'a',
                minJavascript: '10.7.0',
            },
            'javascript',
        );
        expect(exported.recipe.blockly).toBeUndefined();
        expect(exported.recipe.javascript).toBeUndefined();
        expect(exported.code?.file).toBe('my-recipe.js');
        const placeholders = [...exported.code!.text.matchAll(/\{\{[^}]+\}\}/g)].map(match => match[0]);
        expect(placeholders).toHaveLength(2);
        expect(exported.code!.text).toContain("log('hm.0.unknown');");
        expect(exported.code!.text).not.toMatch(/'\{\{|"\{\{/);

        // a state chosen instead of its device keeps the name of the state
        expect(items[0].device?.name).toBe('Lamp');
        const asState = items.map(item => ({ ...item, kind: 'state' as const }));
        const { recipe } = buildRecipe(code, asState, {
            id: 'x',
            title: { en: 'x', de: 'x' },
            description: { en: 'x', de: 'x' },
            author: 'a',
            minJavascript: '10.7.0',
        });
        expect(Object.values(recipe.inputs).map(input => input.title)).toEqual([
            { en: 'on', de: 'on' },
            { en: 'Note', de: 'Note' },
        ]);
    });
});
