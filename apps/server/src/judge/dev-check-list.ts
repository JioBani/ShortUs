import { checks } from './check-list';
import { ExampleCodeCheck } from './checks/examples/example-code.check';
import { ExampleLlmCheck } from './checks/examples/example-llm.check';

export const devChecks = [...checks, new ExampleCodeCheck(), new ExampleLlmCheck()];
