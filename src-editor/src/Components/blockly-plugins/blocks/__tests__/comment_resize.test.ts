import { Blocks, Events, Workspace, type Block } from 'blockly/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commentChains, resizeComment, snappedCommentResize } from '../comment_resize';

describe('comment statement resize', () => {
    let workspace: Workspace;

    beforeEach(() => {
        Blocks.resize_test_wrapper = {
            init(this: Block) {
                this.setPreviousStatement(true);
                this.setNextStatement(true);
                this.appendStatementInput('STACK');
            },
        };
        Blocks.resize_test_statement = {
            init(this: Block) {
                this.setPreviousStatement(true);
                this.setNextStatement(true);
                this.appendStatementInput('NESTED');
            },
        };
        workspace = new Workspace();
    });

    afterEach(() => {
        workspace.dispose();
        delete Blocks.resize_test_wrapper;
        delete Blocks.resize_test_statement;
    });

    const ids = (blocks: Block[]): string[] => blocks.map(block => block.id);
    const append = (a: Block, b: Block): void => {
        a.nextConnection!.connect(b.previousConnection!);
    };
    const setup = (): { wrapper: Block; a: Block; b: Block; c: Block; d: Block; nested: Block } => {
        const wrapper = workspace.newBlock('resize_test_wrapper', 'wrapper');
        const a = workspace.newBlock('resize_test_statement', 'a');
        const b = workspace.newBlock('resize_test_statement', 'b');
        const c = workspace.newBlock('resize_test_statement', 'c');
        const d = workspace.newBlock('resize_test_statement', 'd');
        const nested = workspace.newBlock('resize_test_statement', 'nested');
        wrapper.getInput('STACK')!.connection!.connect(a.previousConnection!);
        append(a, b);
        append(wrapper, c);
        append(c, d);
        c.getInput('NESTED')!.connection!.connect(nested.previousConnection!);
        return { wrapper, a, b, c, d, nested };
    };

    it('absorbs and releases direct siblings, preserving order and nested input', () => {
        const { wrapper, c, nested } = setup();
        expect(resizeComment(wrapper, 1)).toBe(true);
        expect(ids(commentChains(wrapper).inside)).toEqual(['a', 'b', 'c']);
        expect(ids(commentChains(wrapper).outside)).toEqual(['d']);
        expect(c.getInputTargetBlock('NESTED')).toBe(nested);
        expect(resizeComment(wrapper, -2)).toBe(true);
        expect(ids(commentChains(wrapper).inside)).toEqual(['a']);
        expect(ids(commentChains(wrapper).outside)).toEqual(['b', 'c', 'd']);
        expect(c.getInputTargetBlock('NESTED')).toBe(nested);
    });

    it('supports empty wrappers and absorbing the entire remaining chain', () => {
        const { wrapper } = setup();
        expect(resizeComment(wrapper, -2)).toBe(true);
        expect(ids(commentChains(wrapper).inside)).toEqual([]);
        expect(ids(commentChains(wrapper).outside)).toEqual(['a', 'b', 'c', 'd']);
        expect(resizeComment(wrapper, 4)).toBe(true);
        expect(ids(commentChains(wrapper).inside)).toEqual(['a', 'b', 'c', 'd']);
        expect(ids(commentChains(wrapper).outside)).toEqual([]);
    });

    it('rejects invalid counts without mutation and snaps to sibling midpoints', () => {
        const { wrapper } = setup();
        expect(resizeComment(wrapper, 3)).toBe(false);
        expect(resizeComment(wrapper, -3)).toBe(false);
        expect(ids(commentChains(wrapper).inside)).toEqual(['a', 'b']);
        expect(snappedCommentResize(9, [20, 40], [20, 40])).toBe(0);
        expect(snappedCommentResize(10, [20, 40], [20, 40])).toBe(1);
        expect(snappedCommentResize(40, [20, 40], [20, 40])).toBe(2);
        expect(snappedCommentResize(-19, [20, 40], [20, 40])).toBe(0);
        expect(snappedCommentResize(-20, [20, 40], [20, 40])).toBe(-1);
        expect(snappedCommentResize(-50, [20, 40], [20, 40])).toBe(-2);
    });

    it('does not move executable siblings into or out of a disabled wrapper', () => {
        const { wrapper } = setup();
        wrapper.setDisabledReason(true, 'test');
        expect(resizeComment(wrapper, 1)).toBe(false);
        expect(resizeComment(wrapper, -1)).toBe(false);
        expect(ids(commentChains(wrapper).inside)).toEqual(['a', 'b']);
        expect(ids(commentChains(wrapper).outside)).toEqual(['c', 'd']);
    });

    it('rejects incompatible boundary connections without detaching blocks', () => {
        const { wrapper, b, c } = setup();
        b.nextConnection!.setCheck('inner');
        c.previousConnection!.setCheck('outer');
        expect(resizeComment(wrapper, 1)).toBe(false);
        expect(ids(commentChains(wrapper).inside)).toEqual(['a', 'b']);
        expect(ids(commentChains(wrapper).outside)).toEqual(['c', 'd']);
    });

    it('uses one undo group and restores both chains on undo/redo', async () => {
        const { wrapper } = setup();
        await new Promise(resolve => setTimeout(resolve, 10));
        workspace.clearUndo();
        expect(resizeComment(wrapper, 2)).toBe(true);
        expect(Events.getGroup()).toBe('');
        await new Promise(resolve => setTimeout(resolve, 10));
        workspace.undo(false);
        expect(ids(commentChains(wrapper).inside)).toEqual(['a', 'b']);
        expect(ids(commentChains(wrapper).outside)).toEqual(['c', 'd']);
        workspace.undo(true);
        expect(ids(commentChains(wrapper).inside)).toEqual(['a', 'b', 'c', 'd']);
        expect(ids(commentChains(wrapper).outside)).toEqual([]);
    });
});
