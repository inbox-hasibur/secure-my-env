//! Standalone CLI entry point for `secure-my-env`.

mod commands;

use clap::{Parser, Subcommand};
use commands::{PackArgs, UnpackArgs, run_pack, run_unpack};

#[derive(Debug, Parser)]
#[command(
    name = "secure-my-env",
    version = secure_my_env_core::VERSION,
    about = "Zero-friction encrypted .env packer and smart merger"
)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Debug, Subcommand)]
enum Commands {
    /// Encrypt a local .env file or pasted environment variables into .env.enc
    Pack(PackArgs),
    /// Decrypt .env.enc and create or merge with local .env
    Unpack(UnpackArgs),
}

fn run(cli: Cli) -> Result<(), String> {
    match cli.command {
        Commands::Pack(args) => run_pack(args),
        Commands::Unpack(args) => run_unpack(args),
    }
}

fn main() {
    let cli = Cli::parse();
    if let Err(err) = run(cli) {
        eprintln!("error: {err}");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use clap::CommandFactory;
    use commands::CliStrategy;

    #[test]
    fn verify_clap_cli_definition() {
        Cli::command().debug_assert();
    }

    #[test]
    fn parses_pack_with_inline_paste_and_unpack_with_strategy() {
        let pack_cli = Cli::try_parse_from([
            "secure-my-env",
            "pack",
            "PORT=3000\nAPI_KEY=abc",
            "--password",
            "pw",
        ])
        .expect("pack command should parse");
        match pack_cli.command {
            Commands::Pack(args) => {
                assert_eq!(args.paste.as_deref(), Some("PORT=3000\nAPI_KEY=abc"));
                assert_eq!(args.password.as_deref(), Some("pw"));
            }
            Commands::Unpack(_) => panic!("expected Pack subcommand"),
        }

        let unpack_cli = Cli::try_parse_from([
            "secure-my-env",
            "unpack",
            "--strategy",
            "merge",
            "--password-env",
            "SECURE_MY_ENV_PASS",
            "--no-gitignore",
        ])
        .expect("unpack command should parse");
        match unpack_cli.command {
            Commands::Unpack(args) => {
                assert_eq!(args.strategy, Some(CliStrategy::Merge));
                assert_eq!(args.password_env.as_deref(), Some("SECURE_MY_ENV_PASS"));
                assert!(args.no_gitignore);
            }
            Commands::Pack(_) => panic!("expected Unpack subcommand"),
        }
    }
}
