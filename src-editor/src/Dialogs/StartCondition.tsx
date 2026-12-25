import React, { useEffect, useState } from 'react';
import {
    Alert,
    Autocomplete,
    Button,
    Checkbox,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControl,
    FormControlLabel,
    IconButton,
    InputLabel,
    MenuItem,
    Paper,
    Select,
    TextField,
} from '@mui/material';
import {
    Add as IconAdd,
    Check as IconOk,
    Close as IconCancel,
    Delete as IconDelete,
    HourglassEmpty as IconWait,
    MoreHoriz as IconSelect,
} from '@mui/icons-material';
import {
    DialogSelectID,
    I18n,
    type AdminConnection,
    type IobTheme,
    type ThemeName,
    type ThemeType,
} from '@iobroker/gui-components';

import {
    DEFAULT_TIMEOUT_MS,
    formatValue,
    isInstanceCondition,
    parseNumber,
    parseValue,
    type ReadyCondition,
    type StartCondition,
} from '../startCondition';

/** A condition while it is edited: the fields keep what the user types */
interface Row {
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

function newRow(kind: Row['kind']): Row {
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

function toRow(condition: ReadyCondition): Row {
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

function toCondition(row: Row): ReadyCondition {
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
const isDuration = (text: string): boolean => !text.trim() || (parseNumber(text) ?? -1) >= 0;
const isNumber = (text: string): boolean => !text.trim() || parseNumber(text) !== undefined;

const isValid = (row: Row): boolean =>
    row.kind === 'instance'
        ? /^[^.\s*]+\.\d+$/.test(row.instance.trim())
        : !!row.id.trim() &&
          !row.id.includes('*') &&
          (!row.maxAge.trim() || !!((parseNumber(row.maxAge) ?? 0) > 0)) &&
          isNumber(row.min) &&
          isNumber(row.max);

interface DialogStartConditionProps {
    socket: AdminConnection;
    theme: IobTheme;
    themeName: ThemeName;
    themeType: ThemeType;
    startCondition: StartCondition | null;
    /** The new start condition, null if the script starts at once. Saving stays the user's decision */
    onChange: (startCondition: StartCondition | null) => void;
    onClose: () => void;
}

/** Edits what must be available before the first line of a script runs */
const DialogStartCondition: React.FC<DialogStartConditionProps> = ({
    socket,
    theme,
    themeName,
    themeType,
    startCondition,
    onChange,
    onClose,
}) => {
    const [rows, setRows] = useState<Row[]>(() => (startCondition?.all || []).map(toRow));
    const [stable, setStable] = useState(() => (startCondition ? String((startCondition.stableMs || 0) / 1000) : '2'));
    const [timeout, setTimeoutText] = useState(() => String((startCondition?.timeoutMs || DEFAULT_TIMEOUT_MS) / 1000));
    const [onTimeout, setOnTimeout] = useState<'wait' | 'fail'>(startCondition?.onTimeout || 'wait');
    const [instances, setInstances] = useState<string[]>([]);
    /** The key of the row an ID is selected for */
    const [selectFor, setSelectFor] = useState<number | null>(null);

    useEffect(() => {
        let mounted = true;
        socket
            .getAdapterInstances('')
            .then(list => {
                if (mounted) {
                    setInstances(list.map(obj => obj._id.replace(/^system\.adapter\./, '')).sort());
                }
            })
            .catch((e: unknown) => console.warn(`Cannot read instances: ${e as Error}`));
        return () => {
            mounted = false;
        };
    }, [socket]);

    const update = (key: number, change: Partial<Row>): void =>
        setRows(rows.map(row => (row.key === key ? { ...row, ...change } : row)));

    const valid = rows.every(isValid) && isDuration(stable) && (parseNumber(timeout) ?? 0) > 0;

    const apply = (): void => {
        onChange(
            rows.length
                ? {
                      all: rows.map(toCondition),
                      stableMs: Math.round((parseNumber(stable) || 0) * 1000),
                      timeoutMs: Math.round((parseNumber(timeout) || 0) * 1000),
                      onTimeout,
                  }
                : null,
        );
        onClose();
    };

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

    const renderField = (
        label: string,
        value: string,
        onText: (text: string) => void,
        error: boolean,
        width = 130,
    ): React.JSX.Element => (
        <TextField
            variant="standard"
            label={label}
            value={value}
            error={error}
            style={{ width }}
            onChange={e => onText(e.target.value)}
        />
    );

    const renderRow = (row: Row): React.JSX.Element => (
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
                        {renderCheckbox(I18n.t('startCondition_mustBeConnected'), row.connected, connected =>
                            update(row.key, { connected }),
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
                onClick={() => setRows(rows.filter(r => r.key !== row.key))}
            >
                <IconDelete />
            </IconButton>
        </Paper>
    );

    return (
        <>
            <Dialog
                open
                maxWidth="sm"
                fullWidth
                onClose={onClose}
            >
                <DialogTitle style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <IconWait />
                    {I18n.t('Start condition')}
                </DialogTitle>
                <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <Alert severity="info">{I18n.t('startCondition_help')}</Alert>
                    {rows.map(renderRow)}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        <Button
                            color="grey"
                            variant="outlined"
                            startIcon={<IconAdd />}
                            onClick={() => setRows([...rows, newRow('instance')])}
                        >
                            {I18n.t('Instance')}
                        </Button>
                        <Button
                            color="grey"
                            variant="outlined"
                            startIcon={<IconAdd />}
                            onClick={() => setRows([...rows, newRow('state')])}
                        >
                            {I18n.t('startCondition_state')}
                        </Button>
                    </div>
                    {rows.length ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: '8px 16px' }}>
                            {renderField(I18n.t('startCondition_stable'), stable, setStable, !isDuration(stable), 200)}
                            {renderField(
                                I18n.t('startCondition_timeout'),
                                timeout,
                                setTimeoutText,
                                !((parseNumber(timeout) ?? 0) > 0),
                                200,
                            )}
                            <FormControl
                                variant="standard"
                                style={{ minWidth: 260 }}
                            >
                                <InputLabel>{I18n.t('startCondition_onTimeout')}</InputLabel>
                                <Select
                                    variant="standard"
                                    value={onTimeout}
                                    onChange={e => setOnTimeout(e.target.value)}
                                >
                                    <MenuItem value="wait">{I18n.t('startCondition_onTimeout_wait')}</MenuItem>
                                    <MenuItem value="fail">{I18n.t('startCondition_onTimeout_fail')}</MenuItem>
                                </Select>
                            </FormControl>
                        </div>
                    ) : null}
                </DialogContent>
                <DialogActions>
                    <Button
                        variant="contained"
                        color="primary"
                        disabled={!valid}
                        startIcon={<IconOk />}
                        onClick={apply}
                    >
                        {I18n.t('Apply')}
                    </Button>
                    <Button
                        variant="contained"
                        color="grey"
                        startIcon={<IconCancel />}
                        onClick={onClose}
                    >
                        {I18n.t('Cancel')}
                    </Button>
                </DialogActions>
            </Dialog>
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

export default DialogStartCondition;
