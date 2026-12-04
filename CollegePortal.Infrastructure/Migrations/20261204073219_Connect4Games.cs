using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CollegePortal.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class Connect4Games : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Connect4Games",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Mode = table.Column<int>(type: "integer", nullable: false),
                    Status = table.Column<int>(type: "integer", nullable: false),
                    Player1Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Player2Id = table.Column<Guid>(type: "uuid", nullable: true),
                    IsBot = table.Column<bool>(type: "boolean", nullable: false),
                    Board = table.Column<string>(type: "character varying(42)", maxLength: 42, nullable: false),
                    CurrentTurn = table.Column<int>(type: "integer", nullable: false),
                    Winner = table.Column<int>(type: "integer", nullable: false),
                    IsDraw = table.Column<bool>(type: "boolean", nullable: false),
                    InviteCode = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true),
                    InvitedUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    RematchOfGameId = table.Column<Guid>(type: "uuid", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    StartedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    FinishedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    LastMoveAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    Version = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Connect4Games", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Connect4Games_AspNetUsers_InvitedUserId",
                        column: x => x.InvitedUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_Connect4Games_AspNetUsers_Player1Id",
                        column: x => x.Player1Id,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Connect4Games_AspNetUsers_Player2Id",
                        column: x => x.Player2Id,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Connect4QueueEntries",
                columns: table => new
                {
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    MatchedGameId = table.Column<Guid>(type: "uuid", nullable: true),
                    MatchedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    Version = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Connect4QueueEntries", x => x.UserId);
                    table.ForeignKey(
                        name: "FK_Connect4QueueEntries_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Connect4Moves",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    GameId = table.Column<Guid>(type: "uuid", nullable: false),
                    Number = table.Column<int>(type: "integer", nullable: false),
                    Player = table.Column<int>(type: "integer", nullable: false),
                    Column = table.Column<int>(type: "integer", nullable: false),
                    Row = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Connect4Moves", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Connect4Moves_Connect4Games_GameId",
                        column: x => x.GameId,
                        principalTable: "Connect4Games",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Connect4Games_InviteCode",
                table: "Connect4Games",
                column: "InviteCode",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Connect4Games_InvitedUserId",
                table: "Connect4Games",
                column: "InvitedUserId");

            migrationBuilder.CreateIndex(
                name: "IX_Connect4Games_Player1Id_CreatedAt",
                table: "Connect4Games",
                columns: new[] { "Player1Id", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Connect4Games_Player2Id_CreatedAt",
                table: "Connect4Games",
                columns: new[] { "Player2Id", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Connect4Games_RematchOfGameId",
                table: "Connect4Games",
                column: "RematchOfGameId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Connect4Games_Status_CreatedAt",
                table: "Connect4Games",
                columns: new[] { "Status", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Connect4Moves_GameId_Number",
                table: "Connect4Moves",
                columns: new[] { "GameId", "Number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Connect4QueueEntries_MatchedGameId_CreatedAt",
                table: "Connect4QueueEntries",
                columns: new[] { "MatchedGameId", "CreatedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Connect4Moves");

            migrationBuilder.DropTable(
                name: "Connect4QueueEntries");

            migrationBuilder.DropTable(
                name: "Connect4Games");
        }
    }
}
