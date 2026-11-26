using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CollegePortal.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddWord404 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Word404Words",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Word = table.Column<string>(type: "character varying(6)", maxLength: 6, nullable: false),
                    Length = table.Column<int>(type: "integer", nullable: false),
                    IsActive = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uuid", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Word404Words", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Word404Rounds",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    WordId = table.Column<Guid>(type: "uuid", nullable: false),
                    Length = table.Column<int>(type: "integer", nullable: false),
                    Attempts = table.Column<int>(type: "integer", nullable: false),
                    IsSolved = table.Column<bool>(type: "boolean", nullable: false),
                    IsFailed = table.Column<bool>(type: "boolean", nullable: false),
                    StartedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    CompletedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Word404Rounds", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Word404Rounds_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_Word404Rounds_Word404Words_WordId",
                        column: x => x.WordId,
                        principalTable: "Word404Words",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Word404Guesses",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    RoundId = table.Column<Guid>(type: "uuid", nullable: false),
                    Number = table.Column<int>(type: "integer", nullable: false),
                    Guess = table.Column<string>(type: "character varying(6)", maxLength: 6, nullable: false),
                    Marks = table.Column<string>(type: "character varying(6)", maxLength: 6, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Word404Guesses", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Word404Guesses_Word404Rounds_RoundId",
                        column: x => x.RoundId,
                        principalTable: "Word404Rounds",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Word404Guesses_RoundId_Number",
                table: "Word404Guesses",
                columns: new[] { "RoundId", "Number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Word404Rounds_UserId_Length_IsSolved",
                table: "Word404Rounds",
                columns: new[] { "UserId", "Length", "IsSolved" });

            migrationBuilder.CreateIndex(
                name: "IX_Word404Rounds_UserId_WordId",
                table: "Word404Rounds",
                columns: new[] { "UserId", "WordId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Word404Rounds_WordId",
                table: "Word404Rounds",
                column: "WordId");

            migrationBuilder.CreateIndex(
                name: "IX_Word404Words_Length",
                table: "Word404Words",
                column: "Length");

            migrationBuilder.CreateIndex(
                name: "IX_Word404Words_Word",
                table: "Word404Words",
                column: "Word",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Word404Guesses");

            migrationBuilder.DropTable(
                name: "Word404Rounds");

            migrationBuilder.DropTable(
                name: "Word404Words");
        }
    }
}
