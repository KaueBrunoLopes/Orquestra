/** Política de segurança do acesso operacional (sem persistir ou registrar a senha). */
export const MIN_OPERATOR_PASSWORD_LENGTH=14;
export function validOperatorPassword(value:unknown):value is string {
 if(typeof value!=='string'||value.length<MIN_OPERATOR_PASSWORD_LENGTH||value.length>128)return false;
 if(/[\u0000-\u001f\u007f]/.test(value))return false;
 return /\p{L}/u.test(value)&&/\p{N}/u.test(value)&&new TextEncoder().encode(value).length<=256;
}
