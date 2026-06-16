import * as _oclif_core_lib_interfaces_parser_js from '@oclif/core/lib/interfaces/parser.js';
import { Command } from '@oclif/core';

declare class Ci extends Command {
    static description: string;
    static flags: {
        config: _oclif_core_lib_interfaces_parser_js.OptionFlag<string, _oclif_core_lib_interfaces_parser_js.CustomOptions>;
        'fail-on': _oclif_core_lib_interfaces_parser_js.OptionFlag<string[] | undefined, _oclif_core_lib_interfaces_parser_js.CustomOptions>;
        org: _oclif_core_lib_interfaces_parser_js.BooleanFlag<boolean>;
        'github-token': _oclif_core_lib_interfaces_parser_js.OptionFlag<string | undefined, _oclif_core_lib_interfaces_parser_js.CustomOptions>;
        'cloudflare-token': _oclif_core_lib_interfaces_parser_js.OptionFlag<string | undefined, _oclif_core_lib_interfaces_parser_js.CustomOptions>;
        'cloudflare-account-id': _oclif_core_lib_interfaces_parser_js.OptionFlag<string | undefined, _oclif_core_lib_interfaces_parser_js.CustomOptions>;
    };
    run(): Promise<void>;
}

export { Ci as default };
