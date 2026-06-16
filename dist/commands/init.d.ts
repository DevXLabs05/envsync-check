import { Command } from '@oclif/core';

declare class Init extends Command {
    static description: string;
    run(): Promise<void>;
}

export { Init as default };
