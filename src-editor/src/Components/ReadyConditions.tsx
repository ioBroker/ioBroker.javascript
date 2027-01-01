import React, { useEffect, useState } from 'react';
import {
    Autocomplete,
    Button,
    Checkbox,
    FormControlLabel,
    IconButton,
    Paper,
    TextField,
    Typography,
} from '@mui/material';
import { Add as IconAdd, Delete as IconDelete, MoreHoriz as IconSelect } from '@mui/icons-material';
import {
    DialogSelectID,
    I18n,
    type AdminConnection,
    type IobTheme,
    type ThemeName,
    type ThemeType,
} from '@iobroker/gui-components';

import {
    formatValue,
    getScheduledInstances,
    isInstanceCondition,
    parseNumber,
    parseValue,
    type ReadyCondition,
} from '../startCondition';

/** A condition while it is edited: the fields keep what the user types */
export interface ConditionRow {
    key: number;
    kind: 'instance' | 'state';
    instance: string;
    connected: boolean;
    id: string;
    ack: boolean;
    good: boolean;
    maxAge: string;
    equals: string;
    min: string;
    max: string;
    /** What the dialog does not show, e.g. another quality, is kept */
    original?: ReadyCondition;
}

let nextKey = 1;

export function newRow(kind: ConditionRow['kind']): ConditionRow {
    return {
        key: nextKey++,
        kind,
        instance: '',
        connected: true,
        id: '',
        ack: true,
        good: true,
        maxAge: '',
        equals: '',
        min: '',
        max: '',
    };
}

export function toRow(condition: ReadyCondition): ConditionRow {
    if (isInstanceCondition(condition)) {
        return {
            ...newRow('instance'),
            instance: condition.instance,
            connected: condition.connected !== false,
            original: condition,
        };
    }
    return {
        ...newRow('state'),
        id: condition.id,
        ack: condition.ack === true,
        good: condition.q === 0,
        maxAge: condition.maxAgeMs ? String(condition.maxAgeMs / 1000) : '',
        equals: formatValue(condition.equals),
        min: formatValue(condition.min),
        max: formatValue(condition.max),
        original: condition,
    };
}

export function toCondition(row: ConditionRow): ReadyCondition {
    if (row.kind === 'instance') {
        return { instance: row.instance.trim(), connected: row.connected };
    }
    const original = row.original && !isInstanceCondition(row.original) ? row.original : undefined;
    const maxAge = parseNumber(row.maxAge);
    const equals = parseValue(row.equals);
    const min = parseNumber(row.min);
    const max = parseNumber(row.max);
    const ack = row.ack ? true : original?.ack === false ? false : undefined;
    const q = row.good ? 0 : original?.q || undefined;
    return {
        id: row.id.trim(),
        ...(ack === undefined ? undefined : { ack }),
        ...(q === undefined ? undefined : { q }),
        ...(maxAge ? { maxAgeMs: Math.round(maxAge * 1000) } : undefined),
        ...(equals === undefined ? undefined : { equals }),
        ...(min === undefined ? undefined : { min }),
        ...(max === undefined ? undefined : { max }),
    };
}

/** Empty or a number that is not negative */
export const isDuration = (text: string): boolean => !text.trim() || (parseNumber(text) ?? -1) >= 0;
export const isNumber = (text: string): boolean => !text.trim() || parseNumber(text) !== undefined;

export const isValid = (row: ConditionRow): boolean =>
    row.kind === 'instance'
        ? /^[^.\s*]+\.\d+$/.test(row.instance.trim())
        : !!row.id.trim() &&
          !row.id.includes('*') &&
          (!row.maxAge.trim() || !!((parseNumber(row.maxAge) ?? 0) > 0)) &&
          isNumber(row.min) &&
          isNumber(row.max);

/** What the dialogs with conditions need of the editor */
export interface ConditionContext {
    socket: AdminConnection;
    theme: IobTheme;
    themeName: ThemeName;
    themeType: ThemeType;
}

/**
 * A field for a number or a short text
 *
 * @param label the label
 * @param value the text in it
 * @param onText called with the new text
 * @param error whether the text is invalid
 * @param width the width in pixels
 */
export function renderField(
    label: string,
    value: string,
    onText: (text: string) => void,
    error: boolean,
    width = 130,
): React.JSX.Element {
    return (
        <TextField
            variant="standard"
            label={label}
            value={value}
            error={error}
            style={{ width }}
            onChange={e => onText(e.target.value)}
        />
    );
}

interface ReadyConditionsProps extends ConditionContext {
    rows: ConditionRow[];
    onRows: (rows: ConditionRow[]) => void;
}

/** The list of conditions for instances and states: of the start condition of a script and of a pause */
const ReadyConditions: React.FC<ReadyConditionsProps> = ({ rows, onRows, socket, theme, themeName, themeType }) => {
    const [instances, setInstances] = useState<string[]>([]);
    /** The instances that are started by a schedule */
    const [scheduled, setScheduled] = useState<string[]>([]);
    /** The key of the row an ID is selected for */
    const [selectFor, setSelectFor] = useState<number | null>(null);

    useEffect(() => {
        let mounted = true;
        socket
            .getAdapterInstances('')
            .then(list => {
                if (mounted) {
                    setInstances(list.map(obj => obj._id.replace(/^system\.adapter\./, '')).sort());
                    setScheduled(getScheduledInstances(list));
                }
            })
            .catch((e: unknown) => console.warn(`Cannot read instances: ${e as Error}`));
        return () => {
            mounted = false;
        };
    }, [socket]);

    const update = (key: number, change: Partial<ConditionRow>): void =>
        onRows(rows.map(row => (row.key === key ? { ...row, ...change } : row)));

    const renderCheckbox = (
        label: string,
        checked: boolean,
        onCheck: (checked: boolean) => void,
    ): React.JSX.Element => (
        <FormControlLabel
            control={
                <Checkbox
                    size="small"
                    checked={checked}
                    onChange={e => onCheck(e.target.checked)}
                />
            }
            label={label}
        />
    );

    const renderRow = (row: ConditionRow): React.JSX.Element => (
        <Paper
            key={row.key}
            variant="outlined"
            style={{ padding: '8px 12px', display: 'flex', alignItems: 'flex-start', gap: 8 }}
        >
            <div style={{ flex: 1, minWidth: 0 }}>
                {row.kind === 'instance' ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: '4px 16px' }}>
                        <Autocomplete
                            freeSolo
                            options={instances}
                            inputValue={row.instance}
                            onInputChange={(_e, instance) => update(row.key, { instance })}
                            style={{ width: 260 }}
                            renderInput={params => (
                                <TextField
                                    {...params}
                                    variant="standard"
                                    label={I18n.t('Instance')}
                                    error={!!row.instance && !isValid(row)}
                                />
                            )}
                        />
                        {scheduled.includes(row.instance.trim()) ? (
                            <Typography
                                variant="caption"
                                style={{ width: '100%' }}
                            >
                                {I18n.t('startCondition_scheduled')}
                            </Typography>
                        ) : (
                            renderCheckbox(I18n.t('startCondition_mustBeConnected'), row.connected, connected =>
                                update(row.key, { connected }),
                            )
                        )}
                    </div>
                ) : (
                    <>
                        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                            <TextField
                                variant="standard"
                                fullWidth
                                label={I18n.t('startCondition_stateId')}
                                value={row.id}
                                error={row.id.includes('*')}
                                onChange={e => update(row.key, { id: e.target.value })}
                            />
                            <IconButton
                                size="small"
                                title={I18n.t('Insert object ID')}
                                onClick={() => setSelectFor(row.key)}
                            >
                                <IconSelect />
                            </IconButton>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: '4px 16px' }}>
                            {renderCheckbox(I18n.t('startCondition_ack'), row.ack, ack => update(row.key, { ack }))}
                            {renderCheckbox(I18n.t('startCondition_good'), row.good, good => update(row.key, { good }))}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px' }}>
                            {renderField(
                                I18n.t('startCondition_maxAge'),
                                row.maxAge,
                                maxAge => update(row.key, { maxAge }),
                                !!row.maxAge.trim() && !((parseNumber(row.maxAge) ?? 0) > 0),
                                160,
                            )}
                            {renderField(
                                I18n.t('startCondition_equals'),
                                row.equals,
                                equals => update(row.key, { equals }),
                                false,
                                100,
                            )}
                            {renderField(
                                I18n.t('startCondition_min'),
                                row.min,
                                min => update(row.key, { min }),
                                !isNumber(row.min),
                                75,
                            )}
                            {renderField(
                                I18n.t('startCondition_max'),
                                row.max,
                                max => update(row.key, { max }),
                                !isNumber(row.max),
                                75,
                            )}
                        </div>
                    </>
                )}
            </div>
            <IconButton
                size="small"
                title={I18n.t('Delete')}
                onClick={() => onRows(rows.filter(r => r.key !== row.key))}
            >
                <IconDelete />
            </IconButton>
        </Paper>
    );

    return (
        <>
            {rows.map(renderRow)}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <Button
                    color="grey"
                    variant="outlined"
                    startIcon={<IconAdd />}
                    onClick={() => onRows([...rows, newRow('instance')])}
                >
                    {I18n.t('Instance')}
                </Button>
                <Button
                    color="grey"
                    variant="outlined"
                    startIcon={<IconAdd />}
                    onClick={() => onRows([...rows, newRow('state')])}
                >
                    {I18n.t('startCondition_state')}
                </Button>
            </div>
            {selectFor !== null ? (
                <DialogSelectID
                    theme={theme}
                    imagePrefix="../.."
                    themeName={themeName}
                    themeType={themeType}
                    socket={socket}
                    types={['state']}
                    selected={rows.find(row => row.key === selectFor)?.id || ''}
                    onOk={selected => {
                        const id = Array.isArray(selected) ? selected[0] : selected;
                        if (id) {
                            update(selectFor, { id });
                        }
                    }}
                    onClose={() => setSelectFor(null)}
                />
            ) : null}
        </>
    );
};

export default ReadyConditions;
