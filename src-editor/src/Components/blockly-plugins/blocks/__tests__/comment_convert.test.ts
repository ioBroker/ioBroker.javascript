import { Blocks, Events, Workspace, type Block } from 'blockly/core';
import { FieldMultilineInput } from '@blockly/field-multilineinput';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canConvertComment, convertComment } from '../comment_convert';

const original = { comment: Blocks.comment, comment_statement: Blocks.comment_statement };

describe('convert legacy Blockly comment', () => {
    let workspace: Workspace;

    beforeEach(() => {
        Blocks.comment = {
            init(this: Block) {
                this.appendDummyInput().appendField(new FieldMultilineInput('Comment'), 'COMMENT');
                this.setPreviousStatement(true);
                this.setNextStatement(true);
            },
        };
        Blocks.comment_statement = {
            init(this: Block) {
                this.appendDummyInput().appendField(new FieldMultilineInput('Comment'), 'COMMENT');
                this.appendStatementInput('STACK');
                this.setPreviousStatement(true);
                this.setNextStatement(true);
            },
        };
        Blocks.convert_test_statement = {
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
        Events.setGroup(false);
        if (original.comment) {
            Blocks.comment = original.comment;
        } else {
            delete Blocks.comment;
        }
        if (original.comment_statement) {
            Blocks.comment_statement = original.comment_statement;
        } else {
            delete Blocks.comment_statement;
        }
        delete Blocks.convert_test_statement;
    });

    const connect = (a: Block, b: Block): void => {
        a.nextConnection!.connect(b.previousConnection!);
    };

    it('preserves multiline text, exact coordinates, disabled state and data on a standalone comment', () => {
        const block = workspace.newBlock('comment');
        block.setFieldValue('first\nsecond', 'COMMENT');
        block.data = 'custom-data';
        block.setDisabledReason(true, 'test');
        block.moveBy(145, 88);
        const position = block.getRelativeToSurfaceXY();
        const replacement = convertComment(block)!;
        expect(replacement.type).toBe('comment_statement');
        expect(replacement.getFieldValue('COMMENT')).toBe('first\nsecond');
        expect(replacement.getRelativeToSurfaceXY()).toEqual(position);
        expect(replacement.data).toBe('custom-data');
        expect(replacement.getDisabledReasons()).toContain('test');
        expect(replacement.getInputTargetBlock('STACK')).toBeNull();
        expect(workspace.getBlockById(block.id)).toBeNull();
        expect(workspace.getTopBlocks(false)).toEqual([replacement]);
    });

    it('leaves the following block and all nested inputs connected, rather than wrapping them', () => {
        const preceding = workspace.newBlock('convert_test_statement');
        const legacy = workspace.newBlock('comment');
        const following = workspace.newBlock('convert_test_statement');
        const nested = workspace.newBlock('convert_test_statement');
        connect(preceding, legacy);
        connect(legacy, following);
        following.getInput('NESTED')!.connection!.connect(nested.previousConnection!);
        const replacement = convertComment(legacy)!;
        expect(preceding.getNextBlock()).toBe(replacement);
        expect(replacement.getNextBlock()).toBe(following);
        expect(following.getInputTargetBlock('NESTED')).toBe(nested);
        expect(replacement.getInputTargetBlock('STACK')).toBeNull();
    });

    it('preserves placement at the start of a nested statement input', () => {
        const parent = workspace.newBlock('convert_test_statement');
        const legacy = workspace.newBlock('comment');
        const following = workspace.newBlock('convert_test_statement');
        parent.getInput('NESTED')!.connection!.connect(legacy.previousConnection!);
        connect(legacy, following);
        const replacement = convertComment(legacy)!;
        expect(parent.getInputTargetBlock('NESTED')).toBe(replacement);
        expect(replacement.getNextBlock()).toBe(following);
        expect(replacement.getInputTargetBlock('STACK')).toBeNull();
    });

    it('does not convert read-only, nondeletable, or already converted blocks', () => {
        const legacy = workspace.newBlock('comment');
        legacy.setEditable(false);
        expect(canConvertComment(legacy)).toBe(false);
        expect(convertComment(legacy)).toBeNull();
        legacy.setEditable(true);
        legacy.setDeletable(false);
        expect(convertComment(legacy)).toBeNull();
        expect(convertComment(workspace.newBlock('comment_statement'))).toBeNull();
        expect(legacy.isDisposed()).toBe(false);
    });

    it('undoes and redoes the entire conversion in one step without replacing the following blocks', async () => {
        const preceding = workspace.newBlock('convert_test_statement');
        const legacy = workspace.newBlock('comment');
        const following = workspace.newBlock('convert_test_statement');
        legacy.setFieldValue('Keep this comment', 'COMMENT');
        connect(preceding, legacy);
        connect(legacy, following);
        await vi.waitFor(() => {
            expect(workspace.getUndoStack().some(event => event instanceof Events.BlockMove && event.blockId === following.id)).toBe(true);
        });
        workspace.clearUndo();
        const replacement = convertComment(legacy)!;
        expect(Events.getGroup()).toBe('');
        await vi.waitFor(() => {
            expect(workspace.getUndoStack().some(event => event instanceof Events.BlockDelete && event.blockId === legacy.id)).toBe(true);
        });
        const groups = new Set(workspace.getUndoStack().map(event => event.group));
        expect(groups.size).toBe(1);
        expect(groups.has('')).toBe(false);
        workspace.undo(false);
        const restored = workspace.getBlockById(legacy.id)!;
        expect(restored.type).toBe('comment');
        expect(restored.getFieldValue('COMMENT')).toBe('Keep this comment');
        expect(preceding.getNextBlock()).toBe(restored);
        expect(restored.getNextBlock()).toBe(following);
        workspace.undo(true);
        const redo = workspace.getBlockById(replacement.id)!;
        expect(redo.type).toBe('comment_statement');
        expect(preceding.getNextBlock()).toBe(redo);
        expect(redo.getNextBlock()).toBe(following);
        expect(redo.getInputTargetBlock('STACK')).toBeNull();
    }, 15000);
});
