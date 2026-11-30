using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CollegePortal.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddKnowledgeFolders : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "FolderId",
                table: "KnowledgeFiles",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "KnowledgeFolders",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    GroupKey = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    Description = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    CreatorId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_KnowledgeFolders", x => x.Id);
                    table.ForeignKey(
                        name: "FK_KnowledgeFolders_AspNetUsers_CreatorId",
                        column: x => x.CreatorId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_KnowledgeFiles_FolderId",
                table: "KnowledgeFiles",
                column: "FolderId");

            migrationBuilder.CreateIndex(
                name: "IX_KnowledgeFolders_CreatorId",
                table: "KnowledgeFolders",
                column: "CreatorId");

            migrationBuilder.CreateIndex(
                name: "IX_KnowledgeFolders_GroupKey_Name",
                table: "KnowledgeFolders",
                columns: new[] { "GroupKey", "Name" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_KnowledgeFiles_KnowledgeFolders_FolderId",
                table: "KnowledgeFiles",
                column: "FolderId",
                principalTable: "KnowledgeFolders",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_KnowledgeFiles_KnowledgeFolders_FolderId",
                table: "KnowledgeFiles");

            migrationBuilder.DropTable(
                name: "KnowledgeFolders");

            migrationBuilder.DropIndex(
                name: "IX_KnowledgeFiles_FolderId",
                table: "KnowledgeFiles");

            migrationBuilder.DropColumn(
                name: "FolderId",
                table: "KnowledgeFiles");
        }
    }
}
