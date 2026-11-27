using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CollegePortal.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddChatBackgroundCosmetics : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "ChatBackgroundBrightness",
                table: "AspNetUsers",
                type: "integer",
                nullable: false,
                defaultValue: 100);

            migrationBuilder.AddColumn<string>(
                name: "ChatBackgroundEffect",
                table: "AspNetUsers",
                type: "character varying(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ChatBackgroundImageDataUrl",
                table: "AspNetUsers",
                type: "character varying(3000000)",
                maxLength: 3000000,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ChatBackgroundImageUpdatedAt",
                table: "AspNetUsers",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ChatBackgroundOpacity",
                table: "AspNetUsers",
                type: "integer",
                nullable: false,
                defaultValue: 100);

            migrationBuilder.AddColumn<int>(
                name: "ChatBackgroundSpeed",
                table: "AspNetUsers",
                type: "integer",
                nullable: false,
                defaultValue: 100);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ChatBackgroundBrightness",
                table: "AspNetUsers");

            migrationBuilder.DropColumn(
                name: "ChatBackgroundEffect",
                table: "AspNetUsers");

            migrationBuilder.DropColumn(
                name: "ChatBackgroundImageDataUrl",
                table: "AspNetUsers");

            migrationBuilder.DropColumn(
                name: "ChatBackgroundImageUpdatedAt",
                table: "AspNetUsers");

            migrationBuilder.DropColumn(
                name: "ChatBackgroundOpacity",
                table: "AspNetUsers");

            migrationBuilder.DropColumn(
                name: "ChatBackgroundSpeed",
                table: "AspNetUsers");
        }
    }
}
