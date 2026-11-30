import { Utils } from '@bsv/sdk'

/** Deployment-unique identity code: UTF-8 bytes of "ASSERT-0". */
export const IDENTITY_CODE: number[] = Utils.toArray('ASSERT-0', 'utf8')

export const DID_PROTOCOL_ID: [2, string] = [2, 'assert did control']
export const DID_SUBJECT_KEY_ID = 'subject'
export const DID_CONTROLLER_KEY_ID = 'controller'
export const DID_OUTPUT_SATS = 1
