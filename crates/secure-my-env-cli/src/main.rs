//! Standalone CLI entry point for `secure-my-env`.

mod commands;

use clap::{Parser, Subcommand};
use commands::{PullArgs, PushArgs, run_pull, run_push};

#[derive(Debug, Parser)]
#[command(
    name = "secure-my-env",
    version = secure_my_env_core::VERSION,
    about = "Zero-friction encrypted .env push/pull and smart merger"
)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Debug, Subcommand)]
enum Commands {
    /// Encrypt local .env (or pasted secrets) into commit-safe .env.enc
    #[command(alias = "pack")]
    Push(PushArgs),
    /// Decrypt .env.enc and create or merge with local .env
    #[command(alias = "unpack")]
    Pull(PullArgs),
}

fn run(cli: Cli) -> Result<(), String> {
    match cli.command {
        Commands::Push(args) => run_push(args),
        Commands::Pull(args) => run_pull(args),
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
    fn parses_push_pull_and_legacy_pack_unpack_aliases() {
        for cmd in ["push", "pack"] {
            let push_cli = Cli::try_parse_from([
                "secure-my-env",
                cmd,
                "PORT=3000\nAPI_KEY=abc",
                "--password",
                "pw",
            ])
            .expect("push command should parse");
            match push_cli.command {
                Commands::Push(args) => {
                    assert_eq!(args.paste.as_deref(), Some("PORT=3000\nAPI_KEY=abc"));
                    assert_eq!(args.password.as_deref(), Some("pw"));
                }
                Commands::Pull(_) => panic!("expected Push subcommand"),
            }
        }

        for cmd in ["pull", "unpack"] {
            let pull_cli = Cli::try_parse_from([
                "secure-my-env",
                cmd,
                "--strategy",
                "merge",
                "--password-env",
                "SECURE_MY_ENV_PASS",
                "--no-gitignore",
            ])
            .expect("pull command should parse");
            match pull_cli.command {
                Commands::Pull(args) => {
                    assert_eq!(args.strategy, Some(CliStrategy::Merge));
                    assert_eq!(args.password_env.as_deref(), Some("SECURE_MY_ENV_PASS"));
                    assert!(args.no_gitignore);
                }
                Commands::Push(_) => panic!("expected Pull subcommand"),
            }
        }
    }
}
