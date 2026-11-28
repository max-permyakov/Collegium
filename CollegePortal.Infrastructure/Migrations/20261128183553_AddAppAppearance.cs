using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CollegePortal.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddAppAppearance : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "AppBackgroundBlur",
                table: "AspNetUsers",
                type: "integer",
                nullable: false,
                defaultValue: 18);

            migrationBuilder.AddColumn<string>(
                name: "AppBackgroundImageDataUrl",
                table: "AspNetUsers",
                type: "character varying(3000000)",
                maxLength: 3000000,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "AppBackgroundImageUpdatedAt",
                table: "AspNetUsers",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "AppBackgroundOpacity",
                table: "AspNetUsers",
                type: "integer",
                nullable: false,
                defaultValue: 100);

            migrationBuilder.AddColumn<string>(
                name: "AppTheme",
                table: "AspNetUsers",
                type: "character varying(20)",
                maxLength: 20,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "AppBackgroundBlur",
                table: "AspNetUsers");

            migrationBuilder.DropColumn(
                name: "AppBackgroundImageDataUrl",
                table: "AspNetUsers");

            migrationBuilder.DropColumn(
                name: "AppBackgroundImageUpdatedAt",
                table: "AspNetUsers");

            migrationBuilder.DropColumn(
                name: "AppBackgroundOpacity",
                table: "AspNetUsers");

            migrationBuilder.DropColumn(
                name: "AppTheme",
                table: "AspNetUsers");
        }
    }
}
