// mesmo formato do `Siape` do sigaa-client: até 7 dígitos, com zeros à esquerda
export const isSiape = (value: string): boolean => /^[0-9]{1,7}$/.test(value);
