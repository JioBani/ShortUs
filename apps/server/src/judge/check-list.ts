import type { Check } from '@shortus/contract';
import type { CheckContext } from './check-context';
import { StructureCheck } from './checks/structure.check';
import { NarrationLengthCheck } from './checks/narration-length.check';
import { NonSpokenTokenCheck } from './checks/non-spoken-token.check';
import { ReadingRateCheck } from './checks/reading-rate.check';
import { SpeechStyleCheck } from './checks/speech-style.check';
import { VocabularyGradeCheck } from './checks/vocabulary-grade.check';
import { NounRunCheck } from './checks/noun-run.check';
import { SentenceLengthCheck } from './checks/sentence-length.check';
import { AdnominalEndingCheck } from './checks/adnominal-ending.check';
import { ScriptPromiseCheck } from './checks/script-promise.check';
import { V2Check } from './checks/v2.check';

export const checks: Check<CheckContext>[] = [
  new StructureCheck(),
  new NarrationLengthCheck(),
  new NonSpokenTokenCheck(),
  new ReadingRateCheck(),
  new SpeechStyleCheck(),
  new VocabularyGradeCheck(),
  new NounRunCheck(),
  new SentenceLengthCheck(),
  new AdnominalEndingCheck(),
  new V2Check('L2'),
  new ScriptPromiseCheck(),
  new V2Check('L5'),
  new V2Check('L8'),
  new V2Check('L9'),
];
